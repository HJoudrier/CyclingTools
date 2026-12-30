/* Virtual Ride 3D Réaliste — matière des coureurs (corps, tenue, casque, lunettes, cheveux, yeux) : un seul matériau physique pour tout le
   corps, qui lit la zone et les coordonnées de matière de chaque sommet (body.js : aRegW, aLoc, aFx) et l'état du coureur (rider-anim.js,
   rangé dans la texture des os : effort, sueur, saleté, flexion des hanches, bouche, paupières…).
     - Peau : diffusion sous la surface par un profil enveloppant par canal, élargi par la courbure (le rouge passe plus loin que le bleu) ;
       deux lobes spéculaires (l'épiderme, puis un film de sueur) ; pores, veines, rougeurs, bronzage du cycliste, barbe rasée.
     - Tissu : maille, liseré doux (sheen), plis qui suivent la pose, coutures, fermeture, poches, dossards, sueur, projections de pluie.
     - Cheveux : ombrage de Kajiya et Kay à deux lobes décalés (reflet blanc, reflet teinté) le long de la mèche.
     - Yeux : paupières qui clignent, iris en creux sous une cornée brillante. Verres : couche mince iridescente.
   Le relief est une hauteur (m) calculée au pixel, changée en normale par ses dérivées ; chaque détail s'efface quand il devient plus fin
   que le pixel (ni scintillement ni moirage). */
import * as THREE from 'three';
import { ANIME } from './style.js';
import { REGION as R, BONES, EDGE } from './body.js';
import { KIND } from './gbuffer.js';
import { NOISE } from './glsl.js';
import { FLUTTER } from './cloth.js';
import { KIT } from './team-kits.js';
import { RIM_MM } from './bike.js';
import { SIZE, THICKNESS } from './rider-build.js';

/* Une ligne de la texture des os, par coureur : os (15 du corps, 2 de la queue de cheval, le bidon), les mêmes à l'image précédente (dans
   le repère actuel du coureur), les quatre pièces du vélo à l'image précédente (cadre, roues, pédalier), puis l'état. */
export const COL = { HAIR: BONES.length, BOTTLE: BONES.length + 2, N: BONES.length + 3 };
COL.PREV = COL.N; COL.PARTS = COL.N * 2; COL.STATE = (COL.PARTS + 4) * 4;
export const ROW_W = COL.STATE + 12 + SIZE / 4;
/** Champs d'état (rang du flottant dans les 16 derniers textels) ; build : le gabarit (rider-build.js), zéro pour le corps modelé. */
export const ST = { speed: 0, effort: 1, sweat: 2, seed: 3, stand: 4, hipL: 5, hipR: 6, breath: 7, jaw: 8, lid: 9, steer: 10, chain: 11, dirt: 12, hide: 13, spin: 14, number: 15, gazeX: 16, gazeY: 17, wet: 18, squint: 19, headY: 20, headZ: 21, axisY: 22, axisZ: 23, cadence: 24, face: 28, look: 44, build: 48 };

export const BONE_FN = /* glsl */`
uniform highp sampler2D uBones;
mat4 rowMat(int c, int y) { return mat4(texelFetch(uBones, ivec2(c, y), 0), texelFetch(uBones, ivec2(c + 1, y), 0), texelFetch(uBones, ivec2(c + 2, y), 0), texelFetch(uBones, ivec2(c + 3, y), 0)); }
vec4 rowState(int k, int y) { return texelFetch(uBones, ivec2(${COL.STATE} + k, y), 0); }
`;

/**
 * Traits d'un coureur, d'après son identité (h, entier) : il garde le même visage d'une image, d'une distance et d'une course à l'autre.
 * [maigreur (0 : joues pleines et lèvres charnues, 1 : joues creusées, pommettes et lèvres fines), longueur du nez, écart des yeux, taille des
 * yeux, largeur de la mâchoire, menton, largeur du nez, arcades, longueur du bas du visage, largeur du visage, pommettes, bosse du nez, lèvres,
 * largeur de la bouche, hauteur des sourcils, oreilles décollées], de -1 à 1 sauf le premier. Les vrais coureurs ont les leurs (js/pro-faces.js).
 */
export const FACE_N = 16;
export function faceTraits(h, out = [], o = 0) {
  let s = (h ^ 0x5bd1e995) >>> 0;
  for (let i = 0; i < FACE_N; i++) {
    s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    const w = ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1, v = Math.sign(w) * Math.abs(w) ** 0.65;      // peu de visages moyens : deux voisins se distinguent
    out[o + i] = i ? i < 8 ? v : 0.6 * v : 0.5 + 0.5 * v;
  }
  out[o + 12] = 1 - 2 * out[o];                                                       // lèvres : fines sur un visage maigre
  return out;
}

/**
 * Du visage moyen des coureurs à celui des coureuses, trait par trait : joues plus pleines, yeux plus grands et moins écartés, mâchoire, menton et nez
 * plus fins, bas du visage plus court, pommettes et sourcils plus hauts. Mesuré sur les photos des deux pelotons (sourire retiré), un peu accentué ;
 * les arcades, la bosse du nez et les lèvres, que la mesure ne voit pas, sont réglées à l'œil.
 */
export const FACE_F = [-0.25, 0, -0.2, 0.5, -0.4, -0.5, -0.55, -0.6, -0.6, -0.1, 0.4, -0.2, 0.5, 0, 0.9, 0];

/** Déplacement (côté, haut, avant, m) d'un point q du visage selon les traits a, b, c, e du coureur (textels 7 à 10 de son état). */
const FACE_MOVE = /* glsl */`
const float EYE_IN = -0.95;      // écart des yeux de la tête modelée, ramené à la moyenne (la peau et le globe ensemble)
vec3 faceMove(vec3 q, vec4 a, vec4 b, vec4 c, vec4 e) {
  float x = abs(q.x), s = q.x < 0.0 ? -1.0 : 1.0, u = q.y, f = q.z, front = smoothstep(0.0, 0.04, f);
  // la tête modelée, ramenée au visage moyen des coureurs mesurés : yeux plus proches, arcades plus basses, bouche plus large et plus haute, menton plus long
  a.yz += vec2(-0.3, EYE_IN); e.yz += vec2(0.75, -1.5); b.x += 0.15;
  float hollow = exp(-pow2((x - 0.052) / 0.02) - pow2((u + 0.056) / 0.022) - pow2((f - 0.055) / 0.03)), bone = exp(-pow2((x - 0.05) / 0.017) - pow2((u + 0.018) / 0.013)) * front;
  vec3 d = vec3(0.6 * s, 0.0, 0.8) * a.x * (0.0022 * bone - 0.0075 * hollow);
  d.y += (0.0046 * smoothstep(-0.012, -0.044, u) * smoothstep(-0.104, -0.078, u) - 0.0024 * smoothstep(-0.09, -0.112, u) * smoothstep(-0.14, -0.118, u)) * smoothstep(0.02, 0.06, f);
  d.x -= q.x * 0.2 * exp(-pow2(x / 0.013) - pow2((u + 0.017) / 0.015)) * smoothstep(0.07, 0.085, f);
  float lips = exp(-pow2(x / 0.022) - pow2((u + 0.0715) / 0.012)) * smoothstep(0.07, 0.085, f);
  d.z += lips * 0.0010 * (e.x - 0.4); d.y += (u + 0.0712) * 0.16 * e.x * lips;
  d.x += q.x * 0.13 * e.y * exp(-pow2((u + 0.0715) / 0.011)) * (1.0 - smoothstep(0.022, 0.036, x)) * smoothstep(0.06, 0.08, f);
  float nose = exp(-pow2(x / 0.0145)) * (1.0 - smoothstep(-0.038, -0.004, u)) * smoothstep(-0.055, -0.046, u) * smoothstep(0.08, 0.097, f);
  d += vec3(q.x * 0.22 * b.z, -0.0022 * a.y, 0.006 * a.y) * nose;
  d.x += s * 0.0024 * a.z * exp(-pow2((x - 0.032) / 0.018) - pow2((u - 0.006) / 0.022)) * front;
  d.x += q.x * 0.08 * b.x * (1.0 - smoothstep(-0.075, -0.03, u)) * smoothstep(-0.135, -0.105, u) * smoothstep(-0.02, 0.03, f);
  d.yz += vec2(-0.0045, 0.002) * max(b.y, 0.4 * b.y) * exp(-pow2(x / 0.03)) * (1.0 - smoothstep(-0.107, -0.09, u)) * smoothstep(0.03, 0.06, f);
  // tout le bas du visage : plus long ou plus court, plus large ou plus étroit ; pommettes, bosse du nez, sourcils, oreilles
  float low = smoothstep(0.004, -0.022, u) * smoothstep(-0.135, -0.112, u);
  d.y += min(u + 0.004, 0.0) * 0.065 * c.x * smoothstep(-0.03, 0.03, f) * smoothstep(-0.14, -0.118, u);
  d.x += q.x * 0.062 * c.y * low * smoothstep(-0.03, 0.02, f);
  d += vec3(1.0 * s, 0.0, 0.55) * 0.0026 * c.z * exp(-pow2((x - 0.053) / 0.018) - pow2((u + 0.022) / 0.014)) * front;
  d.z += 0.0024 * c.w * exp(-pow2(x / 0.0075) - pow2((u + 0.013) / 0.011)) * smoothstep(0.07, 0.09, f);
  d.y += 0.0024 * e.z * exp(-pow2((x - 0.03) / 0.028) - pow2((u - 0.021) / 0.011)) * front;
  d.x += s * 0.0065 * e.w * smoothstep(0.0715, 0.086, x) * smoothstep(-0.048, -0.02, u) * smoothstep(0.012, -0.012, f) * (1.0 - smoothstep(0.015, 0.03, u));
  d.z += 0.0012 * b.w * exp(-pow2((x - 0.03) / 0.025) - pow2((u - 0.021) / 0.009)) * front;
  return d;
}
`;

const BODY_VERT_PARS = BONE_FN + FLUTTER + FACE_MOVE + THICKNESS + /* glsl */`
uniform float uTimeR;
attribute vec4 aSkinI;
attribute vec4 aSkinW;
attribute vec4 aRegW;       // poids des zones (maillot, cuissard, peau, chaussette ou gant)
attribute vec4 aRef;        // position de référence ; w : zone
attribute vec4 aLoc;        // coordonnées de matière (body.js : matter)
attribute vec4 aFx;         // occlusion précalculée, courbure, mâchoire (maillot : m au-delà de l'emmanchure), ampleur du tissu
// par coureur, en deux attributs (WebGL garantit 16 emplacements : 8 pour le corps, 4 pour la matrice, 1 pour l'uv de three.js)
attribute vec4 aTint;       // couleurs sur 24 bits (racine carrée) : maillot, accent, casque, teint
attribute vec3 aWho;        // ligne de la texture des os ; fondu entre niveaux de détail ; motif du maillot
vec3 tint(float c) { vec3 v = vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0; return v * v; }
mat4 skinMat(int c0) {
  int y = int(aWho.x + 0.5);
  return rowMat(c0 + int(aSkinI.x + 0.5) * 4, y) * aSkinW.x + rowMat(c0 + int(aSkinI.y + 0.5) * 4, y) * aSkinW.y
    + rowMat(c0 + int(aSkinI.z + 0.5) * 4, y) * aSkinW.z + rowMat(c0 + int(aSkinI.w + 0.5) * 4, y) * aSkinW.w;
}
// normale du visage déformé : deux tangentes suivies par faceMove (tête penchée de 20,6° dans la pose de référence)
vec3 faceNormal(vec3 n) {
  if (aLoc.w < 0.5 || aLoc.w > 1.5 || aLoc.z < -0.02) return n;
  int y = int(aWho.x + 0.5); vec4 a = rowState(7, y), b = rowState(8, y), c = rowState(9, y), e = rowState(10, y);
  vec3 m = vec3(n.x, dot(n.yz, vec2(0.9359, 0.3523)), dot(n.yz, vec2(-0.3523, 0.9359)));
  vec3 t = normalize(abs(m.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), m) : cross(vec3(1.0, 0.0, 0.0), m)), r = cross(m, t), o = faceMove(aLoc.xyz, a, b, c, e);
  m = normalize(cross(t + (faceMove(aLoc.xyz + t * 0.003, a, b, c, e) - o) / 0.003, r + (faceMove(aLoc.xyz + r * 0.003, a, b, c, e) - o) / 0.003));
  return vec3(m.x, m.y * 0.9359 - m.z * 0.3523, m.y * 0.3523 + m.z * 0.9359);
}
// déformations avant le squelette : corpulence, traits du coureur, bouche, sourcils (cibles de forme du visage), tissu au vent
vec3 bodyMorph(vec3 p, vec3 n) {
  int y = int(aWho.x + 0.5);
  p += n * thickness(aSkinI, aSkinW, aLoc, rowState(12, y), rowState(13, y));      // corpulence
  if (aLoc.w > 0.5 && aLoc.w < 1.5) {
    vec4 s2 = rowState(2, y), s4 = rowState(4, y);
    // la mâchoire tourne autour de son articulation, devant l'oreille ; les sourcils et les pommettes se serrent à l'effort
    float a = s2.x * aFx.z, u = aLoc.y + 0.028, f = aLoc.z + 0.012;
    vec2 d = vec2(u * cos(a) - f * sin(a), u * sin(a) + f * cos(a)) - vec2(u, f);
    float ax = abs(aLoc.x);
    d.x -= s4.w * 0.0028 * exp(-pow2((aLoc.y - 0.021) / 0.009)) * smoothstep(0.05, 0.075, aLoc.z);
    d.x += s4.w * 0.0026 * exp(-pow2((aLoc.y + 0.024) / 0.012) - pow2((ax - 0.036) / 0.016)) * smoothstep(0.03, 0.06, aLoc.z);
    // coins des lèvres tirés à l'effort
    float mc = exp(-pow2((aLoc.y + 0.071) / 0.009) - pow2((ax - 0.022) / 0.009)) * smoothstep(0.05, 0.08, aLoc.z);
    p.x += sign(aLoc.x) * mc * 0.0035 * s4.w;
    vec3 g = faceMove(aLoc.xyz, rowState(7, y), rowState(8, y), rowState(9, y), rowState(10, y)); p.x += g.x; d += g.yz;
    p.y += d.x * 0.9359 - d.y * 0.3523;
    p.z += d.x * 0.3523 + d.y * 0.9359;
  }
  if (aFx.w > 0.01) { float v = rowState(0, y).x; p += n * aFx.w * flutterAmp(v) * (flutter(aRef.xyz, uTimeR + rowState(0, y).w * 9.0, v) + 0.35); }
  if (aLoc.w > 19.5 && aLoc.w < 21.5) { vec4 a = rowState(7, y); p.x += aLoc.z * 0.0023 * (a.z + EYE_IN); p += n * 0.0009 * a.w; }      // l'œil : sa place, sa taille
  if (aLoc.w > 13.5 && aLoc.w < 21.5) {
    // même tête pour tout le peloton : lunettes (14) ou yeux nus (21), selon le coureur ; le reste se réduit à un point
    bool bare = fract(rowState(0, y).w * 5.3) < 0.4;
    if (aLoc.w < 14.5 ? bare : aLoc.w > 20.5 && !bare) p = vec3(0.0, 1.2, 0.0);
  }
  if (aLoc.w > 29.5) {
    // mèches : elles volettent, de plus en plus vers la pointe
    float t = fract(aLoc.w), v = rowState(0, y).x;
    p += t * t * (0.0025 + 0.0011 * min(v, 15.0)) * vec3(sin(uTimeR * 9.0 + aRef.x * 900.0), 0.6 * sin(uTimeR * 7.3 + aRef.x * 1300.0), 0.5 * sin(uTimeR * 11.0 + aRef.x * 700.0));
  }
  return p;
}
`;

const BODY_VARY = /* glsl */`
varying vec4 vRegW;
varying vec4 vRef;
varying vec4 vLoc;
varying vec4 vFx;
flat varying vec4 vJersey;
flat varying vec3 vAccent;
flat varying vec4 vLook;
flat varying vec4 vSkinTone;
`;

/** Couleur linéaire → 24 bits (racine carrée), relue par tint() dans le vertex shader : exacte dans un flottant de 32 bits. */
export const packTint = (c) => { const q = (x) => Math.round(Math.sqrt(Math.max(0, Math.min(1, x))) * 255); return q(c[0]) * 65536 + q(c[1]) * 256 + q(c[2]); };

/** Fondu entre deux niveaux de détail : chacun des deux dessine sa part des pixels (complémentaires), brassée d'une image à l'autre. */
export const FADE = /* glsl */`
void lodFade(float f) {
  if (f > 0.999) return;
  #ifdef VR_LITE
  if (f >= 0.0 ? f < 0.5 : f < -0.5) discard;      // sans accumulation temporelle, un motif fixe à l'écran scintille : bascule nette
  return;
  #endif
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(uFrameR, 64.0), vec2(0.06711056, 0.00583715))));
  if (f >= 0.0 ? n >= f : n < -f) discard;
}
`;
/** Normale déformée par une hauteur h (m) connue au pixel (dérivées d'écran). */
export const BUMP = /* glsl */`
vec3 bumpN(vec3 N, vec3 P, float h, float jump) {
  vec3 sx = dFdx(P), sy = dFdy(P), r1 = cross(sy, N), r2 = cross(N, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) / max(abs(det), 1e-12);
  // pente bornée ; au-delà de jump, ce n'est plus un relief mais un saut d'une matière à l'autre : rien (sinon, des points brillants)
  float s = length(g);
  return normalize(N - g * min(1.0, 0.7 / max(s, 1e-6)) * (1.0 - smoothstep(jump, jump * 1.5, s)));
}
`;

/**
 * Téléphone : un point de l'image couvre 3 à 5 mm du coureur. Plis fins, pores, mailles et veines y sont invisibles, mais le calcul restait à
 * faire en chaque point. Les bruits deviennent leur moyenne et le relief n'est plus lu : le compilateur retire alors tout ce qui n'y servait.
 */
export const flatNoise = (glsl) => '#define vnoise(p) 0.5\n#define vnoise3(p) 0.5\n' + glsl + '\n#undef vnoise\n#undef vnoise3\n';

const JERSEY = /* glsl */`
float seam(float d, float r) { return exp(-d * d / (r * r)); }
// équipe du World Tour : sa planche (team-kits.js), lue au niveau de détail du pixel ; q, en part de planche
uniform mediump sampler2DArray uTeam;
bool teamKit() { return vLook.w > 19.5; }
vec3 kitAt(vec2 q, float px) { return textureLod(uTeam, vec3(q, floor(vLook.w / 20.0) - 1.0), max(0.0, log2(px * float(textureSize(uTeam, 0).x) * ${(1 / KIT.SPAN).toFixed(4)}) - 0.4)).rgb; }
// tour d'un membre, 0 à 1, le milieu à l'extérieur ; les lettres se lisent des deux côtés
float around() { return fract(1.0 + (atan(vLoc.z, vLoc.y) * (vRef.x < 0.0 ? 1.0 : -1.0)) * 0.1591549 + 0.5); }
vec3 kitTorso(float x, float v, float px) {      // x : part de planche depuis son bord gauche
  return kitAt(vec2(x, clamp(${KIT.TOP.toFixed(2)} - v, 0.004, ${(KIT.SPAN * KIT.LOW - 0.008).toFixed(4)}) * ${(1 / KIT.SPAN).toFixed(4)}), px);
}
vec3 kitJersey(int code, bool ok, float px) {
  if (ok && code == 2) return kitAt(vec2(0.004 + 0.492 * around(), ${KIT.LOW.toFixed(2)} + (0.27 + clamp(vLoc.x, -0.255, -0.002)) * ${(1 / KIT.SPAN).toFixed(4)}), px);
  float fx = 0.25 + clamp(vRef.x, -0.212, 0.212) * ${(1 / KIT.SPAN).toFixed(4)};
  // le haut du buste, et sa couture avec la manche ; au cou, la planche est lue tout en haut
  vec3 c = ok && code == 0 ? kitTorso(vLoc.z > 0.0 ? 0.75 - clamp(vLoc.y, -0.212, 0.212) * ${(1 / KIT.SPAN).toFixed(4)} : fx, vLoc.x, px) : kitTorso(fx, code < 2 && abs(vRef.x) < 0.1 ? 0.49 : 0.4, px);
  if (code == 1 && abs(vRef.x) < 0.1) return c;
  float w = max(px, 0.0006);
  return mix(kitAt(vec2(0.25, ${(KIT.LOW + 0.03 / KIT.SPAN).toFixed(4)}), px), c, smoothstep(-w, w, vFx.z)) * (1.0 - 0.14 * seam(vFx.z, 0.0012 + 0.6 * w));
}
vec3 shortsColor(vec3 base, int code, bool ok, float px) {
  if (!teamKit()) return base;
  if (ok && code == 5) return kitAt(vec2(0.504 + 0.492 * around(), 1.0 + clamp(vLoc.x, -0.31, -0.004) * ${(1 / KIT.SPAN).toFixed(4)}), px);
  return kitAt(vec2(0.37, 0.985), 0.0001);
}
// motif d'équipe : rel, hauteur par rapport au buste ; a, abscisse autour du buste
vec3 jerseyColor(vec3 p, float a, int code, bool ok, float px) {
  if (teamKit()) return kitJersey(code, ok, px);
  bool trunk = code == 0 && ok;
  int pat = int(mod(vLook.w, 10.0) + 0.5);
  float k = 0.0, w = max(fwidth(p.y), 0.0006);
  float rel = p.y - 1.25;
  if (pat == 1) k = 1.0 - smoothstep(-w, w, abs(rel - 0.02) - 0.045);                       // bande sur la poitrine
  else if (pat == 2) k = trunk ? smoothstep(-w, w, abs(a) - 0.115) : 1.0;                   // flancs et manches
  else if (pat == 3) k = smoothstep(-w, w, rel - 0.1);                                      // épaules
  else if (pat == 4) k = trunk ? 1.0 - smoothstep(-w, w, abs(p.x) - 0.035) : 0.0;           // bande verticale
  else if (pat == 5) k = smoothstep(-w * 9.0, w * 9.0, abs(fract(rel * 9.0) - 0.5) - 0.25); // cerceaux
  else if (pat == 6) k = smoothstep(-0.2, 0.2, rel);                                        // dégradé
  return mix(vJersey.rgb, vAccent.rgb, k);
}
`;

const BODY_FRAG_PARS = BODY_VARY + BONE_FN + FLUTTER + 'uniform float uFrameR, uTimeR;\n' + FADE + BUMP + JERSEY + /* glsl */`
uniform vec3 uShorts, uSock, uShoe, uGlove;
uniform float uWetB;
uniform sampler2D uKit;       // planche des dossards et des inscriptions (kitAtlas)
// surface au pixel
float bRough, bMetal, bCoat, bCoatR, bAO, bH, bSss, bSpec; vec3 bSheen, bHairT, bHairC; int bKind; bool bSuit;
float band(float x, float a, float b, float w) { return smoothstep(a - w, a + w, x) * (1.0 - smoothstep(b - w, b + w, x)); }
bool darkSkin() { return dot(vSkinTone.rgb, vec3(0.2126, 0.7152, 0.0722)) < 0.3; }      // cheveux et yeux foncés
vec3 rgb24(float c) { vec3 v = vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0; return v * v; }
vec4 ownLook() { return rowState(11, int(vSkinTone.w + 0.5)); }      // vrai coureur (pro-faces.js) : cheveux, barbe, iris, sourcils ; 0 : au hasard
vec3 hairColor(float seed) { float k = fract(seed * 7.31) * (darkSkin() ? 0.34 : 1.0); return k < 0.35 ? vec3(0.022, 0.013, 0.008) : k < 0.65 ? vec3(0.05, 0.026, 0.013) : k < 0.85 ? vec3(0.14, 0.078, 0.034) : vec3(0.25, 0.145, 0.07); }
// inscription ou chiffre de la planche : case i d'une grille 8 × 8
float kit(vec2 uv, float i) { uv = clamp(uv, 0.0, 1.0); vec2 c = vec2(mod(i, 8.0), floor(i / 8.0)); return texture(uKit, (c + vec2(uv.x, 1.0 - uv.y)) / 8.0).r; }
float word(vec2 uv, float line) { if (teamKit() || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0; return texture(uKit, vec2(uv.x, (line + 1.0 - uv.y) / 8.0)).r; }

vec3 skinSurface(vec3 tone, float px, vec4 s0, vec4 s3, int code, bool ok) {
  bKind = 1; bSss = 1.0; bRough = 0.52; bSpec = 0.75;
  vec3 p = vRef.xyz;
  float effort = s0.y, sweat = max(s0.z, uWetB);
  tone = mix(vec3(dot(tone, vec3(0.2126, 0.7152, 0.0722))), tone, 0.78);   // mélanine et hâle : moins saturés que la teinte de base
  vec3 c = tone * 0.9 * (0.93 + 0.14 * vnoise3(p * 34.0)) * (0.97 + 0.06 * vnoise3(p * 160.0));
  float red = 0.12 * vnoise3(p * 21.0 + 4.0);
  float h = 0.0, hair = 0.0;
  if (code == 1) {
    float ax = abs(vLoc.x), u = vLoc.y, f = vLoc.z;
    // joues, nez, oreilles et pommettes plus rouges ; l'effort et le froid les empourprent
    red += (0.35 + 0.65 * effort) * (0.55 * exp(-pow2((ax - 0.043) / 0.022) - pow2((u + 0.032) / 0.022)) * smoothstep(0.02, 0.05, f) + 0.3 * exp(-pow2(ax / 0.016) - pow2((u + 0.038) / 0.014)) * smoothstep(0.09, 0.104, f) + 0.5 * smoothstep(0.076, 0.084, ax));
    // cheveux courts sous le casque, favoris et nuque ; barbe rasée de quelques-uns
    float n = mix(0.5, vnoise3(p * vec3(700.0, 420.0, 700.0)), 1.0 - smoothstep(0.0006, 0.0016, px));
    float line = smoothstep(0.004, -0.012, f - 0.012 + 0.35 * max(0.0, -u - 0.02)) * smoothstep(-0.062, -0.045, u) * smoothstep(0.052, 0.062, ax + 0.9 * max(0.0, -f - 0.02));
    line *= 1.0 - smoothstep(0.0775, 0.0795, ax) * smoothstep(-0.045, -0.03, f);
    hair = line * (0.62 + 0.38 * n);
    // barbe : au hasard, ou celle du coureur (partie entière : 1 joues et menton, 2 moustache, 3 bouc et moustache ; le reste : sa densité)
    vec4 own = ownLook(); float beard = fract(s0.w * 13.7), dense = own.y > 0.5 ? fract(own.y) : 0.0;
    float zone = max(smoothstep(-0.046, -0.082, u - 0.55 * max(0.0, ax - 0.03) + 0.012 * smoothstep(0.05, 0.03, ax)) * smoothstep(-0.02, 0.03, f), 0.7 * exp(-pow2(ax / 0.022) - pow2((u + 0.0565) / 0.005)) * smoothstep(0.07, 0.085, f));
    zone *= 1.0 - smoothstep(0.02, 0.008, length(vec2(ax * 0.55, u + 0.0715))) * 0.9;
    if (own.y == 0.0) hair = max(hair, zone * step(mod(vLook.w, 20.0), 9.5) * smoothstep(0.35, 0.95, beard) * (0.34 + 0.24 * n) * 0.75);
    else if (own.y > 0.5) {
      float lipUp = smoothstep(0.031, 0.021, ax) * exp(-pow2((u + 0.0585 + 0.22 * max(0.0, ax - 0.01)) / 0.0062)) * smoothstep(0.066, 0.08, f), chin = exp(-pow2(ax / 0.022)) * smoothstep(-0.078, -0.086, u) * smoothstep(0.03, 0.06, f);
      zone = own.y < 2.0 ? max(zone, 0.9 * lipUp) : own.y < 3.0 ? lipUp : max(lipUp, chin);
      zone *= smoothstep(0.75, 1.15, length(vec2(ax / 0.0245, (u + 0.0716) / 0.0098)));                                     // les lèvres restent nues
      hair = max(hair, zone * min(1.0, 0.12 + 1.3 * dense) * mix(0.55 + 0.45 * n, 1.0, dense)); h += 0.0013 * zone * dense * dense;
    }
    float fem = step(9.5, mod(vLook.w, 20.0));
    // sourcils : une courbe douce, épaisse vers le nez, qui s'affine et redescend vers la tempe
    float bx = clamp((ax - 0.0145) / 0.0335, 0.0, 1.0), by = u - 0.0212 - 0.0016 * rowState(10, int(vSkinTone.w + 0.5)).z - 0.0008 - 0.0034 * sin(2.15 * bx + 0.42);
    float brow = (1.0 - smoothstep(0.35, 1.0, abs(by) / (0.0043 * (1.0 - 0.2 * fem) * (1.0 + 0.38 * own.w) * mix(1.0, 0.42, bx * bx)))) * smoothstep(0.0125, 0.0175, ax) * smoothstep(0.049, 0.043, ax) * step(0.05, f) * (0.72 + 0.28 * n);
    hair = max(hair, brow * 0.92); c *= 1.0 - 0.4 * brow;
    // lèvres et intérieur de la bouche : la bande étroite de la commissure s'étire quand la mâchoire descend
    float thin = 0.5 - 0.5 * rowState(10, int(vSkinTone.w + 0.5)).x;
    // contour : arc de Cupidon en haut, lèvre du bas un peu plus charnue ; commissures fines
    float mx = clamp(ax / 0.0238, 0.0, 1.0), lv = u + 0.0716 - 0.0017 * mx * mx, full = 1.06 * mix(1.14, 0.76, thin);
    float upper = 0.0086 * full * (1.0 - pow2(mx)) * (0.9 + 0.22 * exp(-pow2((ax - 0.005) / 0.004))), lower = 0.0096 * full * (1.0 - mx * mx * mx);
    float lip = (1.0 - smoothstep(0.72, 1.12, lv > 0.0 ? lv / max(upper, 0.0004) : -lv / max(lower, 0.0004))) * smoothstep(0.0245, 0.0215, ax) * smoothstep(0.075, 0.084, f);
    c = mix(c, c * (lv > 0.0 ? vec3(0.82, 0.53, 0.52) : vec3(0.93, 0.61, 0.59)) * mix(vec3(1.0), vec3(1.04, 0.86, 0.88), fem), lip * (0.8 + 0.12 * fem));
    // bouche fermée : un simple trait d'ombre entre les lèvres ; il devient l'intérieur sombre de la bouche quand la mâchoire descend
    float open = smoothstep(0.012, 0.05, rowState(2, int(vSkinTone.w + 0.5)).x);
    float mo = smoothstep(0.0214, 0.0188, ax) * (1.0 - smoothstep(0.0003 + 0.0002 * open, 0.0011 + 0.0002 * open, abs(lv - 0.0004 * (1.0 - open) * (1.0 - exp(-pow2(ax / 0.004)))))) * step(0.06, f) * (0.55 + 0.45 * open);
    c = mix(c, vec3(0.035, 0.008, 0.007), mo); bSpec *= 1.0 - 0.8 * mo; hair *= 1.0 - mo;
    bRough = mix(bRough, 0.36, lip);
    // narines
    float no = (1.0 - smoothstep(0.5, 1.0, length(vec2((ax - 0.0062) / 0.0038, (u + 0.0495) / 0.0022)))) * smoothstep(0.088, 0.094, f);
    c *= 1.0 - (DETAIL ? 0.65 : 0.4) * no; bAO *= 1.0 - (DETAIL ? 0.5 : 0.0) * no;
    h += 0.00005 * lip * sin(vLoc.x * 5200.0) * (1.0 - smoothstep(0.0002, 0.0005, px));
    // ride du lion et pattes d'oie à l'effort
    float sq = rowState(4, int(vSkinTone.w + 0.5)).w;
    h -= smoothstep(0.3, 0.9, sq) * 0.0006 * (seam(ax - 0.006 - 0.15 * (u - 0.02), 0.0011) * band(u, 0.012, 0.034, 0.004) + seam(fract((u + 0.4 * (ax - 0.05)) * 210.0) - 0.5, 0.25) * band(ax, 0.05, 0.06, 0.003) * band(u, -0.012, 0.012, 0.004) * 0.5);
  } else if (ok) {
    // bronzage du cycliste : la peau que la manche, le cuissard ou la chaussette couvre d'habitude reste claire près de l'ourlet
    float e = code == 2 ? vLoc.x : code == 5 ? vLoc.x : code == 6 ? -vLoc.x : 1.0;
    float pale = 1.0 - smoothstep(0.012, 0.022, e + 0.002 * sin(vLoc.y * 90.0));
    c = mix(c, min(tone * 1.3 + 0.05, vec3(0.9)), 0.6 * pale);
    // coudes, genoux, articulations des doigts
    if (code == 5 || code == 6) red += 0.25 * smoothstep(0.03, 0.06, vLoc.z) * vnoise3(p * 60.0);
    if (code == 4) red += 0.5 * vnoise3(p * 90.0);
    // veines des avant-bras, des mollets et du dos de la main : elles gonflent à l'effort
    if (DETAIL && px < 0.004 && (code == 3 || code == 6 || code == 4 || (code == 5 && vLoc.z > 0.0))) {
      vec2 q = vec2(vLoc.x * (code == 4 ? 20.0 : 8.0), atan(vLoc.y, vLoc.z) * 1.7 + 3.0);
      float vn = vnoise(q + 0.8 * vnoise(q * 1.7 + s0.w * 40.0)), line = 1.0 - smoothstep(0.0, 0.13, abs(vn - 0.5)); line *= line;
      line *= smoothstep(0.35, 0.75, vnoise(q * 0.8 + 7.0));
      h += line * 0.0006 * (0.15 + 0.85 * effort); c = mix(c, c * vec3(0.88, 0.94, 1.0), line * 0.2);
    }
  }
  // l'effort rougit toute la peau
  red += 0.22 * effort;
  c *= mix(vec3(1.0), vec3(1.05, 0.85, 0.81), clamp(red, 0.0, 1.0));
  if (hair > 0.0) { float hw = ownLook().x; vec3 hc = hw > 0.5 ? rgb24(hw) : hairColor(s0.w); c = mix(c, min(hc * 1.1, c * 0.75), hair * 0.93); bSss *= 1.0 - 0.9 * hair; bSpec *= 1.0 - 0.8 * hair; bRough = mix(bRough, 0.78, hair); h += 0.0006 * hair * vnoise3(p * vec3(1100.0, 500.0, 1100.0)); }
  // pores et fins plis
  float fine = 1.0 - smoothstep(0.0005, 0.0014, px);
  if (fine > 0.0) h += fine * (0.00006 * vnoise3(p * 1500.0) + 0.0001 * vnoise3(p * 620.0));
  // sueur : un film brillant, irrégulier, avec des gouttes
  float film = sweat * (0.35 + 0.65 * smoothstep(0.35, 0.75, vnoise3(p * 48.0)));
  if (fine > 0.0) { float dr = smoothstep(0.7, 0.86, vnoise3(p * vec3(420.0, 300.0, 420.0))) * sweat; h += fine * dr * 0.0007; film = max(film, dr); }
  bRough = mix(bRough, bRough * 0.8, film);
  bCoat = (0.1 + 0.75 * film) * (1.0 - 0.7 * hair); bCoatR = mix(0.42, 0.17, film);
  // projections de la route par temps de pluie : mollets et dessous des cuisses
  if (code == 5 || code == 6) { float d = s3.x * smoothstep(0.35, 0.7, vnoise3(p * 230.0)) * smoothstep(0.03, -0.03, vLoc.z); c = mix(c, vec3(0.07, 0.055, 0.04), d * 0.75); }
  bH = h;
  return c;
}

vec3 clothSurface(int reg, vec3 col, float px, vec4 s0, vec4 s1, vec4 s3, int code, bool ok) {
  bKind = 0; bSpec = 0.55;
  vec3 p = vRef.xyz, c = col;
  float h = 0.0, fine = 1.0 - smoothstep(0.0006, 0.002, px), fs = 1.0 - smoothstep(0.0004, 0.0011, px), v = vLoc.x, a = vLoc.y, sweat = s0.z;
  // l'abscisse a saute d'un bout à l'autre sur la ligne du ventre : là, on compte en largeur (p.x)
  float mid = code == 0 && vLoc.z < 0.0 ? 1.0 - smoothstep(0.03, 0.04, abs(p.x)) : 0.0, aa = mix(abs(a), 0.33, mid);
  bool jersey = reg == ${R.JERSEY};
  bRough = jersey ? 0.68 : 0.5; bSheen = c * 0.35 + (jersey ? 0.05 : 0.018);
  // plis : bruit étiré en travers de la traction ; l'amplitude suit la pose
  if (DETAIL && px < 0.02) {
    if (code == 0 && ok) {
      float dorsal = smoothstep(-0.015, 0.03, vLoc.z), hip = max(s1.y, s1.z);
      if (jersey) {
        float ripple = flutter(p, uTimeR + s0.w * 9.0, s0.x) * flutterAmp(s0.x) * 0.55 * vFx.w;
        // ventre et flancs : le buste plié tasse le tissu en travers ; dos : tension en long, des épaules aux poches
        float belly = vnoise(vec2(p.x * 9.0 + 3.0, v * 46.0 + 2.2 * vnoise(vec2(p.x * 14.0, v * 11.0)))) * (1.0 - dorsal) * band(v, 0.02, 0.3, 0.03);
        float back = vnoise(vec2(a * 40.0 + 1.5 * vnoise(vec2(a * 9.0, v * 6.0)), v * 5.0)) * dorsal * band(v, 0.16, 0.44, 0.05);
        float flank = vnoise(vec2((v + a * sign(a) * 0.9) * 42.0, a * 9.0)) * band(aa, 0.095, 0.19, 0.02) * band(v, 0.2, 0.42, 0.04);
        h += ripple + belly * 0.0065 * (0.6 + 0.4 * hip) * (1.0 - 0.5 * s1.x) + back * 0.0022 + flank * 0.006 * (0.7 + 0.6 * s1.x);
      } else {
        // aines : plis serrés en travers du bas-ventre quand la cuisse monte ; bas du dos lisse, tendu
        float side = p.x < 0.0 ? s1.y : s1.z;
        h += vnoise(vec2(p.x * 16.0, v * 60.0 - abs(p.x) * 34.0)) * (1.0 - dorsal) * 0.005 * side;
        h += 0.0016 * vnoise(vec2(a * 22.0, v * 26.0)) * dorsal;
      }
    } else if (code == 2 && ok) {
      float bi = smoothstep(-0.02, 0.02, vLoc.z);
      h += (vnoise(vec2(v * 48.0 + 1.5 * vnoise(vec2(vLoc.y * 30.0, v * 12.0)), vLoc.y * 22.0)) * 0.0034 + 0.001 * bi) * (0.55 + 0.8 * vFx.w) * (1.0 - smoothstep(-0.03, -0.004, v))
        + flutter(p, uTimeR + s0.w * 9.0, s0.x) * flutterAmp(s0.x) * 0.5 * vFx.w;
    } else if (code == 5 && ok) {
      float side = p.x < 0.0 ? s1.y : s1.z, up = v + 0.296;       // m depuis la hanche (cuissard court)
      h += vnoise(vec2(vLoc.y * 18.0 + 5.0, up * 62.0 + 14.0 * vLoc.y)) * smoothstep(-0.01, 0.05, vLoc.z) * band(up, -0.05, 0.13, 0.035) * 0.0052 * side;
      h += vnoise(vec2(vLoc.y * 30.0, up * 34.0)) * smoothstep(0.0, -0.05, vLoc.z) * band(up, 0.02, 0.12, 0.03) * 0.0026 * (1.0 - side);   // sous la fesse, jambe tendue
    }
  }
  h *= 1.0 - smoothstep(0.0015, 0.004, px);      // au loin ou de biais, un pli tient dans un pixel : il ne se voit plus
  if (code == 0 && ok && jersey) {
    float dorsal = step(0.0, vLoc.z), w = max(px, 0.0005);
    // flancs d'une maille plus sombre, coutures
    float sd = 0.052 - abs(aa - 0.202 - 0.02 * v), under = bSuit ? 1.0 : 1.0 - smoothstep(0.24, 0.32, v);   // jusque sous l'aisselle
    if (bSuit) sd = min(sd, 0.19 - v - 0.5 * abs(aa - 0.2));          // combinaison : la pointe du panneau s'arrête sous l'aisselle
    if (bSuit) c = mix(c, shortsColor(uShorts, 0, true, px) + 0.004, smoothstep(-w, w, sd) * under); else c *= 1.0 - 0.18 * smoothstep(-w, w, sd) * under;
    float st = seam(sd, 0.0012 + w * 0.6) * under; h -= 0.0009 * fs * st; c *= 1.0 - 0.22 * st;
    if (dorsal > 0.5) {
      // trois poches : ouvertures élastiques, coutures verticales
      float top = 0.128 - 0.02 * smoothstep(0.035, 0.115, aa), in3 = bSuit ? 0.0 : 1.0 - smoothstep(0.112, 0.114, aa);
      float ln = seam(v - top, 0.0014 + w * 0.5) * in3, vt = (seam(aa - 0.0365, 0.001 + w * 0.5) + seam(aa - 0.113, 0.001 + w * 0.5)) * step(v, top) * step(0.012, v) * (bSuit ? 0.0 : 1.0);
      h += (0.0016 * smoothstep(top + 0.002, top - 0.001, v) * in3 - 0.0007 * fs * vt); c *= 1.0 - 0.5 * ln - 0.28 * vt;
      c *= 1.0 - 0.35 * band(v, top, top + 0.012, 0.004) * in3 * (0.4 + 0.6 * smoothstep(0.03, 0.06, aa));   // ombre dans l'ouverture
      // barre et gel qui dépassent des poches des côtés
      vec2 q = vec2(aa - 0.074, v - top - 0.004);
      float snack = (1.0 - smoothstep(0.0125 - w, 0.0125 + w, abs(q.x))) * band(q.y, -0.002, 0.011, w) * step(0.35, fract(s0.w * 5.3 + (a > 0.0 ? 0.5 : 0.0))) * (bSuit ? 0.0 : 1.0);
      if (snack > 0.0) { vec3 wrap = a > 0.0 ? vec3(0.75, 0.55, 0.05) : vec3(0.65, 0.08, 0.06); c = mix(c, wrap, snack); bRough = mix(bRough, 0.28, snack); h += 0.0022 * snack; }
      // dossards sur les hanches : papier plastifié, épinglé, froissé
      vec2 b = vec2(a - sign(a) * 0.0755, v - 0.066);
      b = vec2(b.x + b.y * 0.12 * sign(a), b.y - b.x * 0.12 * sign(a));
      vec2 e = abs(b) - vec2(0.056, 0.05);
      float bib = 1.0 - smoothstep(-w, w, max(e.x, e.y));
      if (bib > 0.0 && s3.w > 0.5) {
        float num = floor(s3.w + 0.5), n3 = floor(num / 100.0), n2 = floor(mod(num, 100.0) / 10.0), n1 = mod(num, 10.0);
        float cnt = num > 99.5 ? 3.0 : num > 9.5 ? 2.0 : 1.0, cw = 0.034;
        float gx = (cnt * cw * 0.5 - b.x) / cw, gi = floor(gx);
        float dg = cnt > 2.5 ? (gi < 0.5 ? n3 : gi < 1.5 ? n2 : n1) : cnt > 1.5 ? (gi < 0.5 ? n2 : n1) : n1;
        float ink = gx > 0.0 && gx < cnt && abs(b.y + 0.004) < 0.036 ? kit(vec2(fract(gx), (b.y + 0.04) / 0.072), dg) : 0.0;
        float strip = band(b.y, 0.038, 0.06, w);
        vec3 paper = mix(vec3(0.86), vJersey.rgb * 0.8 + 0.02, strip * 0.9);
        c = mix(c, mix(paper, vec3(0.012), ink), bib);
        bRough = mix(bRough, 0.42, bib); bSheen *= 1.0 - bib;
        h = mix(h, h * 0.5 + 0.0014 + 0.0016 * vnoise(b * 46.0 + s0.w * 30.0), bib);
        vec2 pin = abs(b) - vec2(0.05, 0.044);
        float pn = 1.0 - smoothstep(0.0014, 0.0014 + w, length(vec2(pin.x * 0.35, pin.y))); c = mix(c, vec3(0.5), pn * bib); bMetal = pn * bib;
      }
      // nom de l'équipe en travers du haut du dos
      float wd = word(vec2(0.5 - a / 0.2, (v - 0.262) / 0.05), 2.0);
      c = mix(c, dot(c, vec3(0.33)) > 0.28 ? vec3(0.02) : vec3(0.88), wd * 0.95);
      // sueur le long de la colonne ; projections de la roue arrière sous la pluie
      float wet = max(uWetB * 0.8, sweat * smoothstep(0.11, 0.0, aa + 0.1 * vnoise(vec2(a * 30.0, v * 12.0)) - 0.02) * smoothstep(0.05, 0.25, v));
      c *= 1.0 - 0.42 * wet; bRough -= 0.12 * wet; bSheen *= 1.0 - 0.6 * wet;
      float sp = s3.x * smoothstep(0.085, 0.0, aa - 0.05 * vnoise(vec2(v * 22.0, a * 40.0))) * smoothstep(0.42, 0.0, v);
      sp *= 0.35 + 0.65 * smoothstep(0.3, 0.62, vnoise(vec2(a * 260.0, v * 190.0)));
      c = mix(c, vec3(0.085, 0.066, 0.048), clamp(sp, 0.0, 0.9)); bRough = mix(bRough, 0.85, sp * 0.5);
    } else {
      // fermeture à glissière et sa patte
      float z = abs(p.x), zip = 1.0 - smoothstep(0.0022, 0.0022 + w, z);
      h += 0.001 * fs * (1.0 - smoothstep(0.004, 0.007, z)); c = mix(c, vec3(0.03), zip * 0.85); bMetal = zip * 0.4 * fine;
      h -= 0.0008 * fs * seam(z - 0.0075, 0.001);
      float wd = word(vec2(p.x / 0.2 + 0.5, (v - 0.29) / 0.046), 2.0);
      c = mix(c, dot(c, vec3(0.33)) > 0.28 ? vec3(0.02) : vec3(0.88), wd * 0.95);
      c *= 1.0 - 0.3 * max(uWetB, sweat * smoothstep(0.12, 0.0, abs(p.x)) * band(v, 0.2, 0.32, 0.05));
    }
  } else if (jersey && code == 3 && ok) {
    // combinaison de chrono : avant-bras en tissu côtelé (il tient l'air au plus près de la peau), poignet sombre
    float w = max(px, 0.0005), ang = atan(vLoc.y, vLoc.z), cuff = smoothstep(0.15 - w, 0.15 + w, v);
    h += 0.0004 * sin(ang * 38.0) * (1.0 - smoothstep(0.0009, 0.0022, px)) * smoothstep(0.03, 0.036, v) - 0.0006 * fs * seam(v - 0.033, 0.001);
    c = mix(c, shortsColor(uShorts, 0, true, px) + 0.004, cuff); c *= 1.0 - 0.25 * seam(v - 0.033, 0.0012 + w * 0.6);
  } else if (reg == ${R.SHORTS}) {
    float w = max(px, 0.0005);
    if (code == 5 && ok) {
      // bande de maintien siliconée au bas du cuissard, couture extérieure, inscription
      float g = smoothstep(-0.038 - w, -0.038 + w, v);
      bRough = mix(bRough, 0.7, g); h += 0.0005 * g; h -= 0.0007 * fs * seam(v + 0.039, 0.0011);
      c += g * vec3(0.012);
      float ang = atan(vLoc.y, vLoc.z), sd = seam((ang - 1.95) * 0.08, 0.0012 + w * 0.5) + seam((ang - 0.75) * 0.08, 0.0012 + w * 0.5);
      h -= 0.0007 * fs * sd; c = mix(c, c * 0.6 + 0.012, sd * 0.6);
      float wd = word(vec2((p.x < 0.0 ? 1.0 : -1.0) * (v + 0.105) / 0.124 + 0.5, (1.35 - ang) * 0.08 / 0.028 + 0.5), 2.0);
      c = mix(c, mix(vec3(0.75), vJersey.rgb, 0.5), wd * 0.9);
      c = mix(c, vJersey.rgb * 0.75, g * band(v, -0.012, -0.006, w) * 0.9);
    } else if (code == 0 && ok && vLoc.z > 0.0) {
      // contour de la peau de chamois
      float sd = seam(abs(a) - 0.058 - 0.5 * max(0.0, -v - 0.02), 0.0013 + w * 0.5); h -= 0.0008 * fs * sd; c = mix(c, c * 0.55, sd * 0.6);
    }
    float sp = s3.x * smoothstep(0.42, 0.68, 0.5 * vnoise3(p * 190.0) + 0.3 * vnoise3(p * 47.0) + 0.3 * vnoise3(p * 430.0)) * (code == 0 ? smoothstep(0.12, 0.02, abs(a)) * step(0.0, vLoc.z) : smoothstep(0.02, -0.04, vLoc.z) * 0.8);
    c = mix(c, vec3(0.085, 0.066, 0.048), clamp(sp, 0.0, 0.85)); bRough = mix(bRough, 0.8, sp);
    bRough -= 0.14 * uWetB;
  }
  // le public : cotons et toiles amples
  if (DETAIL && code == 9 && px < 0.02) h += 0.005 * vnoise3(p * vec3(17.0, 8.0, 17.0) + 1.6 * vnoise3(p * 5.0));
  // maille : chevrons serrés, visibles seulement de très près
  float knit = 1.0 - smoothstep(0.0003, 0.0008, px);
  if (knit > 0.0) {
    vec3 q = p * (jersey ? 1150.0 : 1500.0);
    h += knit * 0.00007 * (sin(q.x + q.y) * sin(q.y - q.z + sin(q.x) * 0.5));
  }
  bH = h;
  return c;
}

vec3 eyeSurface(vec4 s0, vec4 s2, vec4 s4, float px) {
  // a, b : angles depuis l'axe de l'œil ; paupières : deux arcs qui se ferment
  float a = vLoc.x * vLoc.z, b = vLoc.y, open = (1.0 - s2.y) * (1.0 + 0.09 * rowState(7, int(vSkinTone.w + 0.5)).w), w = max(fwidth(b), 0.012);
  float ka = clamp(a / 0.94, -1.0, 1.0), k = 1.0 - ka * ka, top = mix(-0.2, 0.30 - 0.06 * s4.w, open) * k * (1.0 - 0.16 * ka) + 0.05 * a, bot = mix(-0.2, -0.27 + 0.05 * s4.w, open) * k * (1.0 + 0.2 * ka) + 0.05 * a;
  float in0 = smoothstep(-w, w, top - b) * smoothstep(-w, w, b - bot) * step(0.0, k);
  bKind = 1; bSss = 1.0; bRough = 0.45; bSpec = 0.8; bCoat = 0.15; bCoatR = 0.35; bAO *= 0.85;
  vec3 lid = mix(vec3(dot(vSkinTone.rgb, vec3(0.2126, 0.7152, 0.0722))), vSkinTone.rgb, 0.78) * 0.9 * vec3(1.0, 0.93, 0.91);      // la peau autour, un peu rosée
  bH = 0.0009 * smoothstep(0.0, 0.14, max(b - top, bot - b));
  lid *= 1.0 - 0.3 * seam(b - top - 0.15, 0.04) * step(0.0, k);                                        // pli de la paupière
  float lash = max(smoothstep(0.17, 0.09, abs(b - top)) * step(top, b + 0.03), 0.45 * smoothstep(0.05, 0.0, abs(b - bot))) * smoothstep(-0.02, 0.12, k);
  lid = mix(lid, vec3(0.012), lash * 0.9);
  if (in0 < 0.01) return lid;
  vec2 q = vec2(vLoc.x - s4.x, b - s4.y);
  float r = length(q) * 1.068, an = atan(q.y, q.x), sd = darkSkin() ? 0.9 : fract(s0.w * 3.77);
  vec3 iris = sd < 0.45 ? vec3(0.075, 0.034, 0.014) : sd < 0.7 ? vec3(0.075, 0.13, 0.2) : sd < 0.85 ? vec3(0.07, 0.095, 0.045) : vec3(0.035, 0.018, 0.01);
  float iw = ownLook().z; if (iw > 0.5) iris = rgb24(iw) * 0.62;
  float fib = 0.6 + 0.8 * vnoise(vec2(an * 9.0, r * 9.0 + s0.w * 50.0)) * smoothstep(0.1, 0.45, r);
  // la cornée réfracte : le bord de l'iris opposé à la lumière s'éclaire ; ici, un dégradé vers le bas
  iris *= fib * (1.0 + 0.9 * smoothstep(0.1, -0.35, q.y)) * (1.0 - 0.75 * smoothstep(0.4, 0.47, r));
  vec3 e = mix(iris, vec3(0.52, 0.49, 0.47) * (1.0 - 0.25 * pow2(a / 0.9)), smoothstep(0.455, 0.49, r));
  e = mix(e, vec3(0.42, 0.1, 0.08), smoothstep(0.7, 0.92, -a) * 0.5);                    // caroncule, côté du nez
  e = mix(vec3(0.004), e, smoothstep(0.175, 0.2, r));
  e *= 1.0 - 0.6 * smoothstep(0.17, 0.0, top - b);                                        // ombre de la paupière et des cils
  bH = mix(bH, -0.0006 * smoothstep(0.5, 0.0, r) , in0);
  bRough = mix(bRough, 0.3, in0); bCoat = mix(bCoat, 1.0, in0); bCoatR = mix(bCoatR, 0.04, in0); bSss = mix(bSss, 0.25, in0);
  return mix(lid, e, in0);
}

// matières d'une pièce : chaussette, chaussure, casque, verres, gant, cheveux, œil, sangles
vec3 partSurface(int RG, int code, bool ok, float px, float crowd, vec4 s0, vec4 s2, vec4 s3, vec4 s4) {
  if (RG == ${R.SOCK}) {
    bRough = 0.88; vec3 c = crowd > 0.5 ? vec3(0.08) : uSock;
    bSheen = c * 0.3;
    if (ok && code == 6) {
      float ang = atan(vLoc.y, vLoc.z), w = max(px, 0.0006);
      bH = 0.00055 * sin(ang * 46.0) * (1.0 - smoothstep(0.0012, 0.003, px)) * smoothstep(0.016, 0.02, vLoc.x) + 0.0008 * band(vLoc.x, 0.0, 0.014, 0.001);
      if (crowd < 0.5) c = mix(c, vJersey.rgb * 0.9, band(vLoc.x, 0.024, 0.036, w) + band(vLoc.x, 0.042, 0.046, w));
      c = mix(c, vec3(0.1, 0.08, 0.06), s3.x * 0.8 * smoothstep(0.3, 0.7, vnoise3(vRef.xyz * 190.0)));
    }
    return c;
  }
  if (RG == ${R.SHOE}) {
    // empeigne en microfibre : panneaux, perforations, renfort au talon et à la pointe
    vec3 c = crowd > 0.5 ? mix(vec3(0.6), vec3(0.03), step(0.5, fract(vLook.x * 91.0 + vJersey.x * 7.0))) : mix(uShoe, vec3(0.025), step(0.62, fract(s0.w * 9.1)));
    float f = vLoc.x, u = vLoc.y, s = vLoc.z, w = max(px, 0.0005);
    float l1 = f - 0.07 - 0.9 * (u + 0.03), l2 = f - 0.135 - 0.7 * (u + 0.03);
    float sm = seam(l1, 0.0012 + w * 0.5) + seam(l2, 0.0012 + w * 0.5); bH -= 0.0009 * sm; c *= 1.0 - 0.3 * sm;
    vec2 g = vec2(f, u) * 210.0; float hole = (1.0 - smoothstep(0.16, 0.22, length(fract(g) - 0.5))) * band(f, 0.115, 0.165, 0.002) * band(u, -0.055, -0.022, 0.002) * (1.0 - smoothstep(0.0012, 0.0025, px));
    c *= 1.0 - 0.8 * hole; bH -= 0.0008 * hole;
    if (crowd < 0.5) c = mix(c, vJersey.rgb, band(u + 0.12 * f, -0.036, -0.029, w) * band(f, -0.05, 0.05, w) * 0.9);
    bRough = 0.42; bCoat = 0.35; bCoatR = 0.25; bSpec = 0.8;
    // bord de la semelle de carbone : une ligne nette, au-dessus de la jonction des deux pièces
    float so = 1.0 - smoothstep(-0.062 - w, -0.062 + w, u); c = mix(c, vec3(0.018), so); bH *= 1.0 - so;
    float d = s3.x * smoothstep(0.25, 0.7, vnoise3(vRef.xyz * 150.0) + 0.25 * smoothstep(-0.02, -0.07, u));
    c = mix(c, vec3(0.09, 0.072, 0.052), d * 0.85); bRough = mix(bRough, 0.85, d); bCoat *= 1.0 - d;
    return c;
  }
  if (RG == ${R.HELMET}) {
    float w = max(px, 0.0006), dp = (vLoc.w - 10.0) * 0.02, in1 = smoothstep(0.0036 - w, 0.0036 + w + 0.0008, dp),       // profondeur sous la coque
       rim = vLoc.y - (-0.002 + 0.24 * vLoc.z + 0.28 * max(0.0, vLoc.z - 0.045) - 0.006 * exp(-pow2((vLoc.z + 0.035) / 0.04)));
    vec3 c = vLook.rgb;
    // bande basse noire (coque inférieure), filet, bandeau d'accent au sommet
    float low = 1.0 - smoothstep(0.0105 - w, 0.0105 + w, rim + 0.05 * max(0.0, -vLoc.z - 0.06));
    float net = band(abs(vLoc.x), 0.0125, 0.0165, w);
    #ifndef VR_LITE
    net *= step(0.05, vLoc.y);                               // casque plein des paliers légers : le filet court d'un bord à l'autre
    #endif
    c = mix(c, vAccent.rgb, net);
    c = mix(c, vec3(0.018), low);
    bH = -0.0008 * seam(rim + 0.05 * max(0.0, -vLoc.z - 0.06) - 0.0105, 0.0012);
    float wd = word(vec2((vLoc.x > 0.0 ? -1.0 : 1.0) * (vLoc.z + 0.012) / 0.075 + 0.5, (rim - 0.02) / 0.02), 2.0) * smoothstep(0.06, 0.075, abs(vLoc.x));
    c = mix(c, dot(c, vec3(0.33)) > 0.3 ? vec3(0.02) : vec3(0.85), wd);
    float matte = step(0.55, fract(s0.w * 4.9));
    bRough = mix(0.32, 0.55, matte); bCoat = mix(1.0, 0.25, matte); bCoatR = mix(0.06, 0.35, matte);
    if (in1 > 0.0) { c = mix(c, vec3(0.012), in1); bRough = mix(bRough, 0.8, in1); bCoat *= 1.0 - in1; bAO *= 1.0 - 0.7 * in1; }
    return c;
  }
  if (RG == ${R.LENS}) {
    // écran miroité : interférence d'une couche mince ; l'épaisseur optique varie avec l'angle, la teinte change de coureur à coureur
    float cv = abs(dot(normalize(vNormal), normalize(vViewPosition))), th = 330.0 + 260.0 * fract(s0.w * 6.1) + 90.0 * vLoc.y / 0.03;
    vec3 ph = 12.566 * 1.45 * th * sqrt(1.0 - (1.0 - cv * cv) / 2.1) / vec3(620.0, 540.0, 450.0);
    vec3 c = mix(vec3(0.05, 0.055, 0.065), 0.5 - 0.5 * cos(ph), 0.24);
    bRough = 0.05; bMetal = 0.9; bCoat = 0.6; bCoatR = 0.04;
    return c * 0.6;
  }
  if (RG == ${R.GLOVE}) {
    bRough = 0.78; bSheen = vec3(0.03);
    vec3 c = uGlove;
    if (code == 4 && ok) {
      float w = max(px, 0.0005), top = step(0.0, vLoc.z);
      c = mix(c, vJersey.rgb * 0.75, top * band(vLoc.x, 0.03, 0.05, w) * band(vLoc.y, -0.03, 0.03, w) * 0.85);
      bH = 0.0012 * band(vLoc.x, 0.004, 0.02, 0.002) + 0.0008 * vnoise(vLoc.xy * 170.0) - 0.0006 * seam(vLoc.x - 0.026, 0.001);
    }
    return c;
  }
  if (RG == ${R.HAIR}) {
    float hw = ownLook().x; vec3 hc = crowd > 0.5 ? hairColor(vLook.x) : hw > 0.5 ? rgb24(hw) : hairColor(s0.w);
    bKind = 2; bRough = 0.6; bSpec = 0.0; bHairC = hc;
    float st = vnoise3(vRef.xyz * vec3(900.0, 90.0, 900.0));
    if (vLoc.w < 29.5) bH = 0.0016 * vnoise3(vRef.xyz * vec3(330.0, 40.0, 240.0)) * (1.0 - smoothstep(0.002, 0.006, px));
    if (!DETAIL) hc *= 0.72;
    return hc * (vLoc.w > 29.5 ? 0.72 + 0.42 * st : 0.55 + 0.75 * st);
  }
  if (RG == ${R.EYE}) return eyeSurface(s0, s2, s4, px);
  if (RG == ${R.SOLE}) { bRough = 0.35; bCoat = 0.4; return vec3(0.018); }
  if (RG == ${R.FRAME}) { bRough = 0.3; bCoat = 0.8; bCoatR = 0.1; return mix(vec3(0.02), vAccent.rgb, step(0.5, fract(s0.w * 3.3))); }
  if (RG == ${R.DIAL}) { bRough = 0.35; bCoat = 0.6; bMetal = 0.4; return vec3(0.05); }
  // sangles tissées
  bRough = 0.75; bSheen = vec3(0.02); bH = 0.00025 * sin(vRef.y * 2600.0) * (1.0 - smoothstep(0.0004, 0.0012, px)); return vec3(0.02);
}

vec3 bodyAlbedo() {
  int row = int(vSkinTone.w + 0.5);
  int RG = int(vRef.w + 0.5);
  // la pose ne sert qu'aux plis du tissu, le regard qu'aux yeux
  vec4 s0 = rowState(0, row), s1 = DETAIL ? rowState(1, row) : vec4(0.0), s2 = vec4(0.0), s3 = rowState(3, row), s4 = vec4(0.0);
  if (RG == ${R.EYE}) { s2 = rowState(2, row); s4 = rowState(4, row); }
  float px = length(fwidth(vRef.xyz)) * 0.6;
  int code = int(vLoc.w + 0.5); bool ok = abs(vLoc.w - float(code)) < 0.02 && fwidth(vLoc.w) < 0.02;
  bRough = 0.5; bMetal = 0.0; bCoat = 0.0; bCoatR = 0.15; bSheen = vec3(0.0); bAO = vFx.x; bH = 0.0; bSss = 0.0; bSpec = 1.0; bKind = 0;
  bSuit = code == 8; if (bSuit) code = 0;
  float crowd = step(float(uCrowdRow), float(row));
  if (dot(vRegW, vec4(1.0)) < 0.01) return partSurface(RG, code, ok, px, crowd, s0, s2, s3, s4);
  // peau, maillot, cuissard, chaussette ou gant : la zone la plus présente au pixel, et sa voisine. Les poids varient en ligne
  // droite avec la distance au bord (body.js) : e, la distance du pixel au bord, donne une ligne lissée au pixel et un ourlet à l'échelle.
  int wear = vRef.y < 0.62 ? ${R.SOCK} : ${R.GLOVE}, OT = ${R.SKIN};      // les pieds sont en bas, les mains en haut (pose de référence)
  float m = max(max(vRegW.x, vRegW.y), max(vRegW.z, vRegW.w)), n = 0.0;
  RG = m == vRegW.x ? ${R.JERSEY} : m == vRegW.y ? ${R.SHORTS} : m == vRegW.z ? ${R.SKIN} : wear;
  if (RG != ${R.JERSEY} && vRegW.x > n) { n = vRegW.x; OT = ${R.JERSEY}; }
  if (RG != ${R.SHORTS} && vRegW.y > n) { n = vRegW.y; OT = ${R.SHORTS}; }
  if (RG != ${R.SKIN} && vRegW.z > n) { n = vRegW.z; OT = ${R.SKIN}; }
  if (RG != wear && vRegW.w > n) { n = vRegW.w; OT = wear; }
  float e = ${EDGE} * (m - n), w = clamp(px * 1.2, 0.0002, 0.006);
  vec3 c;
  if (RG == ${R.SKIN}) c = skinSurface(vSkinTone.rgb, px, s0, s3, code, ok);
  else if (RG == ${R.JERSEY}) c = clothSurface(RG, crowd > 0.5 ? vJersey.rgb : teamKit() && OT == ${R.SKIN} && e < 0.021 && !(ok && code > 1) ? kitAt(vec2(0.12, 0.985), 0.0001) : jerseyColor(vRef.xyz, vLoc.y, code, ok, px), px, s0, s1, s3, crowd > 0.5 && code == 0 ? 9 : code, ok);
  else if (RG == ${R.SHORTS}) c = clothSurface(RG, crowd > 0.5 ? vAccent.rgb : shortsColor(uShorts, code, ok, px), px, s0, s1, s3, crowd > 0.5 ? 9 : code, ok);
  else c = partSurface(RG, code, ok, px, crowd, s0, s2, s3, s4);
  // le relief de chaque matière s'éteint au bord, puis le tissu du dessus y monte de son épaisseur, en arrondi
  bH *= smoothstep(0.3 * w, 2.0 * w + 0.001, e);
  bool under = RG == ${R.SKIN} || (RG == ${R.SHORTS} && OT == ${R.JERSEY}) || (RG == ${R.JERSEY} && OT == wear);
  if (bSuit && !under && OT == ${R.SHORTS}) {
    // combinaison : un passepoil et une couture plate entre le haut et l'empiècement sombre
    c = mix(c, vAccent.rgb * 0.8 + 0.03, 1.0 - smoothstep(0.004 - w, 0.004 + w, e)); bH -= 0.0005 * seam(e - 0.005, 0.001 + w);
  } else if (under) {
    // la peau (ou le cuissard) au ras du tissu : dans son ombre
    float k = exp(-e / 0.0022); bAO *= 1.0 - 0.5 * k; c *= 1.0 - 0.22 * k;
  } else {
    // ourlet : le tissu replié (11 mm), plus épais, et sa double piqûre
    float fold = 1.0 - smoothstep(0.0112 - w, 0.0112 + w, e), fs = 1.0 - smoothstep(0.0003, 0.0008, px);
    bH += (0.0007 + 0.0004 * fold) * smoothstep(0.0, 0.0024 + w, e) - 0.0005 * fs * (seam(e - 0.0098, 0.0007) + seam(e - 0.0125, 0.0007));
    c *= 1.0 - 0.1 * fold - 0.2 * (1.0 - smoothstep(0.0, 0.0016 + w, e)) - 0.16 * seam(e - 0.0112, 0.0014 + 0.6 * w);
  }
  // le bord lui-même : les deux matières mêlées selon la part du pixel que chacune couvre
  float cov = 0.5 * clamp(1.0 - e / w, 0.0, 1.0);
  if (cov > 0.0) {
    vec3 o = OT == ${R.JERSEY} ? (crowd > 0.5 ? vJersey.rgb : jerseyColor(vRef.xyz, vLoc.y, code, ok, px)) * 0.72 : OT == ${R.SHORTS} ? (crowd > 0.5 ? vAccent.rgb : shortsColor(uShorts, 0, true, px)) * 0.8
      : OT == ${R.SKIN} ? min(vSkinTone.rgb * 1.1 + 0.03, vec3(0.9)) * 0.75 : (crowd > 0.5 ? vec3(0.08) : OT == ${R.SOCK} ? uSock : uGlove) * 0.8;
    c = mix(c, o, cov);
  }
  return c;
}
`;

/** Éclairage direct : peau (diffusion par canal), cheveux (Kajiya et Kay), sinon le modèle physique de three.js. */
const BODY_LIGHT = /* glsl */`
vec3 bN0;      // normale lissée (sans relief), repère de vue
// part éclairée par canal, sans relief (éclairage court) : même profil que RE_Direct_Rider
vec3 skinWrap(float nl) { if (bSss < 0.01) return vec3(max(nl, 0.0)); vec3 w = bSss * (0.35 + 0.65 * vFx.y) * vec3(0.36, 0.17, 0.11); return clamp((nl + w) / ((1.0 + w) * (1.0 + w)), 0.0, 1.0); }
void RE_Direct_Rider(const in IncidentLight l, const in vec3 gp, const in vec3 N, const in vec3 Vd, const in vec3 Nc, const in PhysicalMaterial m, inout ReflectedLight o) {
  if (bKind == 2) {
    vec3 T = bHairT, H = normalize(l.direction + Vd);
    vec3 t1 = normalize(T + N * 0.12), t2 = normalize(T - N * 0.16);
    float sl = sqrt(max(0.0, 1.0 - pow2(dot(T, l.direction))));
    float s1 = pow(max(0.0, 1.0 - pow2(dot(t1, H))), 60.0), s2 = pow(max(0.0, 1.0 - pow2(dot(t2, H))), 14.0);
    float wrap = clamp(dot(N, l.direction) * 0.6 + 0.4, 0.0, 1.0);
    o.directDiffuse += l.color * m.diffuseContribution * RECIPROCAL_PI * sl * wrap * 0.85;
    o.directSpecular += l.color * wrap * sl * (vec3(0.05) * s1 + bHairC * 0.9 * s2 * 0.35);
    // lumière qui traverse la chevelure à contre-jour
    o.directDiffuse += l.color * bHairC * 0.18 * pow(max(0.0, -dot(l.direction, Vd)), 4.0);
    return;
  }
  if (bSss > 0.01) {
    float ng = dot(bN0, l.direction), nd = dot(N, l.direction);
    // profil par canal : le rouge vient de plus loin, d'une normale plus lisse ; la courbure élargit la pénombre
    vec3 w = bSss * (0.35 + 0.65 * vFx.y) * vec3(0.36, 0.17, 0.11), n3 = vec3(mix(nd, ng, 0.75), mix(nd, ng, 0.35), mix(nd, ng, 0.15));
    vec3 d = clamp((n3 + w) / ((1.0 + w) * (1.0 + w)), 0.0, 1.0);
    o.directDiffuse += l.color * d * BRDF_Lambert(m.diffuseContribution);
    float dl = saturate(nd);
    if (dl > 0.0) {
      vec3 ir = dl * l.color;
      o.directSpecular += ir * BRDF_GGX(l.direction, Vd, N, m) * bSpec;
      #ifdef USE_CLEARCOAT
      clearcoatSpecularDirect += ir * BRDF_GGX_Clearcoat(l.direction, Vd, N, m);
      #endif
    }
    return;
  }
  RE_Direct_Physical(l, gp, N, Vd, Nc, m, o);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Rider
`;

// style animé : la normale de la facette, sauf pour les yeux et ce qui est posé dessus
const FACET_NORMAL = 'if (vLoc.w < 19.5) { vec3 ff = cross(dFdx(vViewPosition), dFdy(vViewPosition)); float fz = length(ff); if (fz > 1e-12) { ff /= fz; normal = dot(ff, vViewPosition) < 0.0 ? -ff : ff; bN0 = normal; } }';
/** Éclairage court du téléphone (objectLit, mat-lite.js) : la peau garde sa diffusion par canal ; les cheveux, le leur, au complet. */
const SHORT = {
  ao: 'bAO', aoS: 'clamp(pow(nv + bAO, 1.0 + 6.0 * bAO) - 1.0 + bAO, 0.0, 1.0)', spec: 'bSpec', rough: 'mix(rg, clamp(bCoatR + 0.12 + gr, 0.0525, 1.0), 0.5 * bCoat)',
  at: 'L * 0.02 - vViewPosition', diffuse: 'skinWrap(nl)', amb: 'mix(vec3(1.0), vec3(1.05, 0.985, 0.96), bSss)', skip: 'bKind == 2', flat: 'vLoc.w < 19.5',
  rim: '(vSkinTone.w > float(uCrowdRow) - 0.5 ? 0.3 : 1.0)',   // style animé : le public garde un contour léger
};

/** Matériau du corps et matériau d'ombre ; U : uniformes communs des coureurs ; crowdRow : première ligne du public. */
export function bodyMaterial(engine, U, colors, crowdRow) {
  // moteur léger : ni liseré du tissu ni vernis séparé (trois lectures d'environnement de moins) ; ce qui était verni est un peu plus lisse
  const lite = engine.Q && engine.Q.lite > 0, tel = lite && engine.Q.lite === 1, pars = `const bool DETAIL = ${!tel};\n` + BODY_FRAG_PARS;
  const m = lite ? new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0 }) : new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(1, 1, 1), clearcoat: 0.01, clearcoatRoughness: 0.15 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U, { uShorts: { value: colors.shorts }, uSock: { value: colors.sock }, uShoe: { value: colors.shoe }, uGlove: { value: colors.glove }, uCrowdRow: { value: crowdRow } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uNeck;\n' + BODY_VERT_PARS + BODY_VARY)
      .replace('#include <beginnormal_vertex>', `mat4 skinM = skinMat(0);
        vec3 objectNormal = normalize((skinM * vec4(faceNormal(normal), 0.0)).xyz);
        vRegW = aRegW; vRef = aRef; vJersey = vec4(tint(aTint.x), aWho.y); vAccent = tint(aTint.y); vLook = vec4(tint(aTint.z), aWho.z); vSkinTone = vec4(tint(aTint.w), aWho.x); vLoc = aLoc; vFx = aFx;
        if (aLoc.w > 29.5) vLoc.xyz = normalize(normalMatrix * mat3(instanceMatrix) * mat3(skinM) * aLoc.xyz);   // mèche : sa direction, en repère de vue`)
      .replace('#include <begin_vertex>', `vec3 restP = bodyMorph(position, normal);
        // dans un casque, l'œil est à la place de la tête : elle est repliée sur la base du cou, qui ferme le buste
        if (rowState(3, int(aWho.x + 0.5)).y > 1.5 && (aLoc.w > 8.5 || (aLoc.w > 0.5 && aLoc.w < 1.5))) restP = uNeck;
        vec3 transformed = (skinM * vec4(restP, 1.0)).xyz;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        // vue cycliste : les bras passent plus près de l'objectif que sa limite proche (0,34 m), qui les découperait en lanières ; leur
        // profondeur y est ramenée juste au-delà, dans l'ordre. Le reste de l'image garde toute la précision du tampon de profondeur
        float view = rowState(3, int(aWho.x + 0.5)).y;      // 1 : vue cycliste ; 2 : casque, où tout le corps est montré, sauf la tête
        if (view > 0.5) {
          // le buste étant caché, le haut des bras plonge vers le bas de l'image : on ne voit pas où il s'arrête
          if (view < 1.5 && aLoc.w > 1.5 && aLoc.w < 3.5) { float dn = max(0.0, 0.42 - gl_Position.w); gl_Position.y -= projectionMatrix[1][1] * 15.0 * dn * dn; }
          gl_Position.z = max(gl_Position.z, gl_Position.w * (0.002 * clamp(gl_Position.w, 0.0, 0.5) - 0.9999));
        }
        ${engine.shared ? `gMotion = mat3(modelMatrix) * mat3(instanceMatrix) * (transformed - (skinMat(${COL.PREV * 4}) * vec4(restP, 1.0)).xyz);` : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\nuniform int uCrowdRow;\n' + NOISE + (tel ? flatNoise(pars) : pars))
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + BODY_LIGHT)
      // la peau reçoit de la lumière un peu au-delà du terminateur : l'ombre portée doit y être lue aussi (shadows.js ne la lit, sur
      // une face simple, que du côté éclairé), sinon un liseré rouge sans ombre
      .replace('#include <lights_fragment_begin>', `
        #if NUM_DIR_LIGHTS > 0
        vec3 vpSun = vViewPosition - directionalLights[0].direction * 0.02;   // ombre lue 2 cm vers le soleil : pas de grain sur les faces rasantes
        #define vViewPosition vpSun
        #endif
        #define DOUBLE_SIDED
        #include <lights_fragment_begin>
        #undef DOUBLE_SIDED
        #undef vViewPosition`)
      .replace('#include <map_fragment>', '#include <map_fragment>\nlodFade(vJersey.w);\nfloat hid = rowState(3, int(vSkinTone.w + 0.5)).y;\nif (hid > 1.5 ? vLoc.w > 8.5 && (vLoc.w < 11.6 || vLoc.w > 12.5)   // casque de réalité virtuelle : ni casque ni cheveux\n  : hid > 0.5 && (vLoc.w < 1.98 || (vLoc.w > 7.5 && vLoc.w < 11.6) || vLoc.w > 12.5)) discard;   // vue cycliste : ni tête ni buste, seulement bras et jambes\ndiffuseColor.rgb = bodyAlbedo();')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(bRough, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = bMetal;')
      .replace('#include <normal_fragment_maps>', `bN0 = normal;
        ${ANIME ? FACET_NORMAL : ''}
        ${tel ? '' : 'normal = bumpN(normal, -vViewPosition, bH, 1.1);'}
        if (bKind == 2) {
          // direction de la mèche : portée par chaque sommet des tubes (hair.js), ou vers le bas du crâne pour une calotte
          vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.25, 0.0)).xyz);
          bHairT = vLoc.w > 29.5 ? normalize(vLoc.xyz) : up;
          bHairT = normalize(bHairT - normal * dot(bHairT, normal) + 1e-5);
        }`)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(mix(bN0, normal, 0.6));\n#endif')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat = bCoat;
        material.clearcoatRoughness = clamp(bCoatR + geometryRoughness, 0.0525, 1.0);
        #else
        material.roughness = mix(material.roughness, clamp(bCoatR + 0.12 + geometryRoughness, 0.0525, 1.0), 0.5 * bCoat);
        #endif
        #ifdef USE_SHEEN
        material.sheenColor = bSheen;
        material.sheenRoughness = 0.42;
        #endif
        material.specularColor *= bSpec; material.specularF90 = mix(1.0, bSpec, 0.6);
        material.specularColorBlended = mix(material.specularColor, diffuseColor.rgb, metalnessFactor);`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        irradiance *= bAO; iblIrradiance *= bAO;
        { float so = clamp(pow(saturate(dot(normal, geometryViewDir)) + bAO, 1.0 + 6.0 * bAO) - 1.0 + bAO, 0.0, 1.0); radiance *= so; clearcoatRadiance *= so; }
        if (bSss > 0.01) iblIrradiance *= mix(vec3(1.0), vec3(1.05, 0.985, 0.96), bSss);
        if (bKind == 2) { radiance *= 0.25; }`);
  };
  m.customProgramCacheKey = () => 'body-v17' + (tel ? 't' : '');
  engine.prepare(m, { kind: KIND.CHARACTER, air: true, lit: SHORT });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + BODY_VERT_PARS)
      .replace('#include <begin_vertex>', 'vec3 transformed = (skinMat(0) * vec4(bodyMorph(position, normal), 1.0)).xyz;');
  };
  depth.customProgramCacheKey = () => 'body-depth-7';
  return { material: m, depth };
}

/** Planche des chiffres (cases d'une grille 8 × 8) et des inscriptions du matériel, dessinée avec les polices du navigateur : aucune marque, le nom du jeu
 *  (ligne 2) et, sur les jantes, leur hauteur (lignes 3 à 7). Les maillots officiels ont leurs planches (team-kits.js). */
export function kitAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const g = c.getContext('2d'), S = 128;
  g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 124px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  for (let i = 0; i < 10; i++) { g.save(); g.translate((i % 8 + 0.5) * S, (Math.floor(i / 8) + 0.5) * S + 6); g.scale(1.15, 1.08); g.fillText(String(i), 0, 0, S * 0.8); g.restore(); }
  g.font = 'italic 900 104px "Arial Black", "Helvetica Neue", Arial, sans-serif';
  const write = (t, line) => { g.save(); g.translate(512, (line + 0.5) * S + 4); g.scale(Math.min(1.9, 960 / g.measureText(t).width), 1); g.fillText(t, 0, 0); g.restore(); };
  write('WATTLAS', 2); RIM_MM.forEach((mm, i) => write('CARBON' + mm, 3 + i));
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
