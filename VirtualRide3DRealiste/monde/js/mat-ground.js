/* Virtual Ride 3D Réaliste — matière du sol, au pixel (GLSL partagé par le terrain et les accotements de la route) :
   - neuf couches (herbe rase, herbe sèche, sous-bois, terre, roche, neige, graviers, boue, éboulis) ; les poids par sommet donnent
     l'occupation du sol, le shader les affine d'après le relief de détail : pente, altitude, creux et arêtes, limites des arbres et
     de la neige, éboulis au pied des couloirs, bancs de roche où l'herbe s'accroche ;
   - au plus trois couches lues par pixel (les plus fortes), mélangées par la hauteur : les cailloux affleurent entre les herbes ;
   - anti-répétition stochastique : pavage hexagonal, chaque cellule lit la texture ailleurs et tournée (Heitz et Neyret, Mikkelsen) ;
   - roche plaquée sur les deux plans les plus face à la surface (« biplanaire »), à une échelle qui grandit avec la distance, avec des
     strates continues à l'échelle de la montagne ; parallaxe avec occlusion de près ;
   - mousse, neige accumulée, forêt vue de loin, humidité et flaques.
   Lectures de texture par pixel : herbe ou terre seule de près 2 à 6 ; trois couches 18 au plus ; roche 4 à 8 (+ 10 de parallaxe à
   moins de 14 m) ; au-delà de 450 m : 1 par couche. */
import { NOISE, RIPPLES, half } from './glsl.js';
import { ANIME } from './style.js';
import { ANIME_GROUND } from './anime.js';
import { SAMPLE, GROUND_TILE, GROUND_RELIEF } from './textures.js';

const arr = (a) => a.map((x) => x.toFixed(4)).join(', ');

/** Pavage hexagonal, parallaxe avec occlusion : sur un tableau de textures quelconque. */
export const TEXTURING = SAMPLE + NOISE + RIPPLES + /* glsl */`
#ifndef VR_TEXTURING
#define VR_TEXTURING
// réglages posés par matDefines ; à défaut (carte du sol de l'herbe, vue de dessus) : sans parallaxe
#ifndef HEX_MIN
#define HEX_MIN 0.05
#define HEX_FAR 260.0
#define MAX_LAYERS 3
#define POM_ROCK 0.0
#endif
mat2 rotM(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// les trois sommets du triangle qui contient st (maille hexagonale) et leurs poids
void hexGrid(vec2 st, out vec2 i1, out vec2 i2, out vec2 i3, out vec3 w) {
  vec2 q = vec2(st.x - 0.57735027 * st.y, 1.15470054 * st.y), b = floor(q), f = q - b;
  float t = 1.0 - f.x - f.y, s = t > 0.0 ? 0.0 : 1.0, s2 = 2.0 * s - 1.0;
  w = vec3(-t * s2, s - f.y * s2, s - f.x * s2);
  i1 = b + s; i2 = b + vec2(s, 1.0 - s); i3 = b + vec2(1.0 - s, s);
}
// lecture stochastique : cell = position (en cellules) dans le monde, uv = position précise dans la texture ; turn : rotation maximale
void hexSample(sampler2DArray ta, sampler2DArray tb, float L, vec2 cell, vec2 uv, vec2 dx, vec2 dy, float turn, bool full, out vec4 A, out vec4 B) {
  vec2 id[3]; vec3 w;
  hexGrid(cell, id[0], id[1], id[2], w);
  w = w * w * w; w = w * w; w /= w.x + w.y + w.z;
  A = vec4(0.0); B = vec4(0.0); float tot = 0.0;
  for (int k = 0; k < 3; k++) {
    if (w[k] < HEX_MIN) continue;
    vec2 r = h22(id[k] + 0.37); mat2 M = rotM((r.x - 0.5) * turn);
    vec2 u = M * uv + r * 5.13, gx = M * dx, gy = M * dy;
    vec4 a = texAg(ta, u, L, gx, gy);
    // la hauteur départage les cellules : la jonction suit les brins et les cailloux
    float g = w[k] * (0.25 + a.a);
    A += a * g; tot += g;
    if (full) { vec4 b = texBg(tb, u, L, gx, gy); b.xy = b.xy * M; B += b * g; }
  }
  A /= tot; B = full ? B / tot : vec4(0.0, 0.0, 0.9, 1.0);
}
// parallaxe avec occlusion : V et le relief sont en unités de uv ; renvoie l'uv touchée, hz : sa hauteur
vec2 pomTrace(sampler2DArray ta, float L, vec2 uv, vec2 dx, vec2 dy, vec3 V, float relief, int n, out float hz) {
  vec2 dir = -V.xy / max(V.z, 0.22) * relief;
  float st = 1.0 / float(n), z = 1.0, h = textureGrad(ta, vec3(uv, L), dx, dy).a, pz = 1.0, ph = h;
  vec2 u = uv, pu = uv;
  for (int k = 0; k < 24; k++) {
    if (k >= n || h >= z) break;
    pz = z; ph = h; pu = u;
    z -= st; u += dir * st;
    h = textureGrad(ta, vec3(u, L), dx, dy).a;
  }
  float a = clamp((pz - ph) / max((pz - ph) + (h - z), 1e-4), 0.0, 1.0);
  hz = mix(pz, z, a);
  return mix(pu, u, a);
}
// auto-ombrage : le rayon vers la lumière sort-il du relief ?
float pomShadow(sampler2DArray ta, float L, vec2 uv, vec2 dx, vec2 dy, vec3 Ld, float relief, float h) {
  if (Ld.z < 0.05) return 1.0;
  vec2 dir = Ld.xy / max(Ld.z, 0.18) * relief * (1.0 - h);
  float o = 0.0;
  for (int k = 1; k <= 5; k++) { float t = float(k) / 5.0; o = max(o, (textureGrad(ta, vec3(uv + dir * t, L), dx, dy).a - mix(h, 1.0, t)) * (1.4 - t)); }
  return 1.0 - 0.75 * clamp(o * 5.0, 0.0, 1.0);
}
#endif
`;

/** Réglages par niveau de qualité (moyenne, haute, ultra) : poids minimal d'une cellule et portée du pavage hexagonal (m), couches lues, parallaxe de la roche,
 *  portée de celle des chaussées (m) ; en moyenne, les pavés seulement, au plus près. */
export const matDefines = (level) => ({
  HEX_MIN: ['0.22', '0.05', '0.03'][level], HEX_FAR: ['70.0', '260.0', '400.0'][level], MAX_LAYERS: [2, 3, 3][level], POM_ROCK: ['0.0', '1.0', '1.0'][level],
  POM_FAR: ['6.0', '16.0', '16.0'][level], POM_STONES: [1, 0, 0][level],
});

/** Couches du sol : lecture d'une couche, roche biplanaire. */
export const GROUND_LAYERS = TEXTURING + /* glsl */`
uniform sampler2DArray uGA, uGB;
uniform vec3 uSunDirG;
const float GT[9] = float[9](${arr(GROUND_TILE)});
const float GH[9] = float[9](${arr(GROUND_RELIEF)});
struct Lay { vec3 a; float h; vec3 n; float r; float o; };   // albédo, hauteur, normale (monde), rugosité, occlusion
// couche i à plat : P position absolue (xz), Q la même à une période près (précision), full : normales et rugosité utiles
Lay layerFlat(int i, vec2 P, vec2 Q, vec2 dx, vec2 dy, vec3 N, bool stoch, bool full) {
  float L = float(i), k = 1.0 / GT[i]; vec4 A, B;
  if (stoch) hexSample(uGA, uGB, L, P * k * 1.35, Q * k, dx * k, dy * k, 6.2831853, full, A, B);
  else {
    A = texAg(uGA, Q * k, L, dx * k, dy * k);
    B = full ? texBg(uGB, Q * k, L, dx * k, dy * k) : vec4(0.0, 0.0, 0.9, 1.0);
  }
  vec3 T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x), Bt = normalize(vec3(0.0, 0.0, 1.0) - N * N.z);
  float nz = sqrt(max(0.0, 1.0 - dot(B.xy, B.xy)));
  return Lay(A.rgb, A.a, normalize(T * B.x + Bt * B.y + N * nz), B.z, B.w);
}
vec2 planeUv(vec3 p, int ax) { return ax == 0 ? p.zy : ax == 1 ? p.xz : p.xy; }
vec3 planeN(vec2 t, int ax) { return ax == 0 ? vec3(0.0, t.y, t.x) : ax == 1 ? vec3(t.x, 0.0, t.y) : vec3(t.x, t.y, 0.0); }
// couche plaquée sur les deux plans les plus face à la surface ; sc : échelle (1 = taille réelle)
Lay layerBiplanar(int i, vec3 Q, vec3 dpx, vec3 dpy, vec3 N, float sc, bool full, float pomK, vec3 V, inout float sun) {
  vec3 n = abs(N);
  int ma = n.x > n.y && n.x > n.z ? 0 : n.y > n.z ? 1 : 2, mi = n.x < n.y && n.x < n.z ? 0 : n.y < n.z ? 1 : 2, me = 3 - ma - mi;
  vec2 w = clamp((vec2(n[ma], n[me]) - 0.5773) / 0.4227 + vec2(0.0, 0.12), 0.0, 1.0); w = w * w * w; w.x += 1e-3; w /= w.x + w.y;
  float k = 1.0 / (GT[i] * sc), L = float(i);
  vec2 u = planeUv(Q, ma) * k + sc * 0.317, gx = planeUv(dpx, ma) * k, gy = planeUv(dpy, ma) * k;
  if (pomK > 0.01) {
    // parallaxe dans le plan dominant seulement
    vec3 Vt = vec3(planeUv(V, ma), abs(V[ma])), Lt = vec3(planeUv(uSunDirG, ma), uSunDirG[ma] * sign(N[ma])); float hz, rel = GH[i] * k * pomK;
    u = pomTrace(uGA, L, u, gx, gy, Vt, rel, 8, hz);
    sun = min(sun, mix(1.0, pomShadow(uGA, L, u, gx, gy, Lt, rel, hz), pomK));
  }
  vec4 A = texAg(uGA, u, L, gx, gy) * w.x, B = full ? texBg(uGB, u, L, gx, gy) * w.x : vec4(0.0, 0.0, 0.88, 1.0);
  vec3 nn = N + planeN(B.xy, ma);
  if (w.y > 0.02) {
    vec2 u2 = planeUv(Q, me) * k + sc * 0.317, g2 = planeUv(dpx, me) * k, g3 = planeUv(dpy, me) * k;
    A += texAg(uGA, u2, L, g2, g3) * w.y;
    if (full) { vec4 b2 = texBg(uGB, u2, L, g2, g3) * w.y; nn += planeN(b2.xy, me); B += b2; }
  }
  return Lay(A.rgb, A.a, normalize(nn), B.z, B.w);
}
Lay layMix(Lay a, Lay b, float t) { return Lay(mix(a.a, b.a, t), mix(a.h, b.h, t), normalize(mix(a.n, b.n, t)), mix(a.r, b.r, t), mix(a.o, b.o, t)); }
// roche ou éboulis à la distance d : la texture grandit d'un facteur 5 par palier, deux échelles mélangées au passage de l'un à l'autre
Lay layerRock(int i, vec3 Q, vec3 dpx, vec3 dpy, vec3 N, float d, vec3 V, inout float sun) {
  // l'échelle varie aussi d'un endroit à l'autre : gros blocs ici, roche menue là ; les joints ondulent au lieu de suivre l'horizontale
  vec3 q = Q; q.y = Q.y * 0.6;
  float big = vnoise3(q / 9.0 + 3.0) - 0.5, f = clamp(log(max(d, 1.0) / 30.0) / 1.609 + 0.9 * big, 0.0, 2.0), fl = floor(f), t = smoothstep(0.35, 0.65, f - fl);
  float s0 = pow(5.0, fl); Q.y += s0 * (1.8 * big + 0.7 * (vnoise3(q / (3.1 * s0)) - 0.5));
  float  pk = i == 4 ? POM_ROCK * (1.0 - smoothstep(7.0, 14.0, d)) : 0.0;
  if (t < 0.01) return layerBiplanar(i, Q, dpx, dpy, N, s0, true, pk, V, sun);
  if (t > 0.99) return layerBiplanar(i, Q, dpx, dpy, N, s0 * 5.0, true, 0.0, V, sun);
  return layMix(layerBiplanar(i, Q, dpx, dpy, N, s0, true, 0.0, V, sun), layerBiplanar(i, Q, dpx, dpy, N, s0 * 5.0, true, 0.0, V, sun), t);
}
// touffes de l'herbe rase : ombre entre les brins, coussins de 30 à 80 cm
float tufts(vec2 p, float h, float d) {
  float f = 1.0 - smoothstep(110.0, 320.0, d);
  if (f <= 0.0) return 1.0;
  float t = 0.6 * vnoise(p * 1.35) + 0.4 * vnoise(p * 3.9 + 7.0);
  return mix(1.0, (0.66 + 0.72 * h) * (0.72 + 0.56 * t), f);
}
// strates à l'échelle de la montagne : bancs clairs et sombres, inclinés et ployés (−1..1) ; aa : épaisseur d'un pixel en altitude
float strata(vec3 P, float bend, float aa) {
  // lits ployés, pincés par endroits ; ils s'effacent là où la roche est massive
  float y = P.y + dot(P.xz, vec2(0.11, -0.07)) + 46.0 * bend + 13.0 * vnoise3(P / vec3(58.0, 90.0, 58.0)) + 4.5 * vnoise3(P / vec3(17.0, 24.0, 17.0) + 9.0);
  float sm = smoothstep(0.30, 0.66, vnoise3(P / vec3(84.0, 46.0, 84.0) + 21.0));
  float s = 0.0;
  for (int k = 0; k < 3; k++) {
    float w = k == 0 ? 31.0 : k == 1 ? 9.5 : 3.1, q = y / w + float(k) * 7.3, i = floor(q), t = q - i;
    float a = h11(i * 1.7 + 3.1 + float(k) * 11.0), b = h11((i + 1.0) * 1.7 + 3.1 + float(k) * 11.0);
    s += (mix(a, b, smoothstep(0.80, 1.0, t)) - 0.5) * (k == 0 ? 0.8 : k == 1 ? 0.75 : 0.45) * (1.0 - smoothstep(0.25, 0.8, aa / w));
  }
  return s * (0.25 + 0.75 * sm);
}
`;

const LAYERS_3 = /* glsl */`  // les trois couches les plus fortes
  int id[3]; float ww[3]; id[0] = id[1] = id[2] = 0; ww[0] = ww[1] = ww[2] = 0.0;
  for (int i = 0; i < 9; i++) {
    float v = w[i];
    if (v > ww[0]) { ww[2] = ww[1]; id[2] = id[1]; ww[1] = ww[0]; id[1] = id[0]; ww[0] = v; id[0] = i; }
    else if (v > ww[1]) { ww[2] = ww[1]; id[2] = id[1]; ww[1] = v; id[1] = i; }
    else if (v > ww[2]) { ww[2] = v; id[2] = i; }
  }
  bool full = dist < 450.0, stoch = dist < HEX_FAR;
  Lay S[3]; float H[3], hmax = -9.0; gSun = 1.0;
  for (int k = 0; k < 3; k++) {
    H[k] = -9.0;
    if (k >= MAX_LAYERS || ww[k] < 0.05 * ww[0] || ww[k] < 0.02) continue;
    int i = id[k];
    if (i == 4 || (i == 8 && sl > 0.5)) S[k] = layerRock(i, Q, dpx, dpy, N, dist, V, gSun);
    else S[k] = layerFlat(i, P.xz, Q.xz, dpx.xz, dpy.xz, N, stoch, full);
    if (i <= 1 || i == 3) S[k].a *= vTint;
    H[k] = S[k].h * 0.8 + ww[k] / ww[0] * 1.2;
    hmax = max(hmax, H[k]);
  }
  // mélange par la hauteur : seules les couches proches du maximum comptent
  float win = mix(0.22, 0.95, smoothstep(25.0, 140.0, dist));   // au loin, un pixel couvre plusieurs touffes : passage progressif
  vec3 alb = vec3(0.0), ns = vec3(0.0); float rough = 0.0, ao = 0.0, tot = 0.0, hh = 0.0, wr = 0.0, wv = 0.0;
  for (int k = 0; k < 3; k++) {
    float b = max(H[k] - hmax + win, 0.0);
    if (H[k] < -5.0 || b <= 0.0) continue;
    alb += S[k].a * b; ns += S[k].n * b; rough += S[k].r * b; ao += S[k].o * b; hh += S[k].h * b; tot += b;
    if (id[k] == 4 || id[k] == 8) wr += b;
    if (id[k] <= 2) wv += b;
  }
  alb /= tot; rough /= tot; ao /= tot; hh /= tot; wr /= tot; wv /= tot;
  vec3 n = normalize(ns);
`;
const LAYERS_2 = /* glsl */`  // les deux couches les plus fortes : une lecture chacune, et la normale de celle qui l'emporte
  int i0 = 0, i1 = 0; float w0 = 0.0, w1 = 0.0;
  for (int i = 0; i < 9; i++) { float v = w[i]; if (v > w0) { w1 = w0; i1 = i0; w0 = v; i0 = i; } else if (v > w1) { w1 = v; i1 = i; } }
  bool r0 = i0 == 4 || (i0 == 8 && sl > 0.5), r1 = i1 == 4 || (i1 == 8 && sl > 0.5);
  gSun = 1.0;
  vec2 fuv = Q.xz + 3.0 * (vec2(na.a, na.g) - 0.5);   // ondulation lente : le motif ne s'aligne plus en damier
  vec4 A0 = texA(uGA, fuv / GT[i0], float(i0)), A1 = texA(uGA, fuv / GT[i1], float(i1)), Br = vec4(0.0, 0.0, 0.9, 1.0); vec3 Nr = N;
  if (r0 || (r1 && w1 > 0.05 * w0)) {
    vec4 Ar; rockL(r0 ? i0 : i1, Q, dpx, dpy, N, dist, nb.r, Ar, Br, Nr);
    if (r0) A0 = Ar; else A1 = Ar;
  }
  if (i0 <= 1 || i0 == 3) A0.rgb *= vTint;
  if (i1 <= 1 || i1 == 3) A1.rgb *= vTint;
  float win = mix(0.22, 0.95, smoothstep(25.0, 140.0, dist)), H0 = A0.a * 0.8 + 1.2, H1 = w1 < 0.05 * w0 ? -9.0 : A1.a * 0.8 + w1 / w0 * 1.2, hm = max(H0, H1);
  float b0 = max(H0 - hm + win, 0.0), b1 = max(H1 - hm + win, 0.0), k1 = b1 / (b0 + b1);
  int ib = k1 > 0.5 ? i1 : i0;
  vec4 Bf = texB(uGB, fuv / GT[ib], float(ib)); bool rb = k1 > 0.5 ? r1 : r0;
  vec3 alb = mix(A0.rgb, A1.rgb, k1), n = rb ? Nr : normalize(N + vec3(Bf.x, 0.0, Bf.y));
  float rough = rb ? Br.z : Bf.z, ao = rb ? Br.w : Bf.w, hh = mix(A0.a, A1.a, k1);
  float wr = (i0 == 4 || i0 == 8 ? 1.0 - k1 : 0.0) + (i1 == 4 || i1 == 8 ? k1 : 0.0), wv = (i0 <= 2 ? 1.0 - k1 : 0.0) + (i1 <= 2 ? k1 : 0.0);
`;

/** Sol complet du terrain (lite : version du moteur léger, qui lit ses bruits dans une texture et deux couches ; fonctions dans js/mat-lite.js) : varyings vWPos, vWNorm, vW0, vW1, vTint, vStripe, vLoc (position précise), vMac (couche de la carte de relief ou −1, creux par sommet). */
const groundShade = (lite) => /* glsl */`
uniform ${lite ? 'mediump ' : ''}sampler2DArray uMacro;
uniform float uWet, uSnow, uRainT, uTimeT, uTree, uSnowLine, uForestFar;
uniform vec2 uRowDir;
uniform vec3 uVineRow, uLavender;
varying vec3 vWPos;
varying vec3 vWNorm;
varying vec4 vW0;
varying vec4 vW1;
varying vec3 vTint;
varying vec2 vLoc;
varying vec2 vMUv;
flat varying float vStripe;
varying float vCav;
flat varying float vMLayer;
vec3 gAlb; float gRough; vec3 gNorm; float gAO; float gSun;
void groundShade() {
  vec3 P = vWPos, V = cameraPosition - P; float dist = length(V); V /= dist;
  vec3 Q = vec3(vLoc.x, P.y, vLoc.y), dpx = dFdx(P), dpy = dFdy(P);
  // relief de détail : normale et creux de la carte de la tuile (tuiles lointaines) ou du sommet (tuile fine)
  vec3 N = normalize(vWNorm); float cav = vCav, big = vCav;
  if (vMLayer > -0.5) {
    vec4 m = texture(uMacro, vec3(vMUv, vMLayer));
    vec2 e = m.xy * 2.0 - 1.0; N = normalize(vec3(e.x, sqrt(max(0.02, 1.0 - dot(e, e))), e.y)); cav = m.z * 2.0 - 1.0; big = m.w * 2.0 - 1.0;
  }
  // mur vertical qui ferme le jour entre deux tuiles (terrain.js) : ses sommets portent la normale du sol ; sa vraie normale en fait une paroi
  vec3 Ng = cross(dpx, dpy); float lg = length(Ng);
  if (lg > 0.0 && abs(Ng.y) < 0.02 * lg) { Ng = vec3(Ng.x, 0.05 * lg, Ng.z); N = normalize(dot(Ng, V) < 0.0 ? vec3(-Ng.x, Ng.y, -Ng.z) : Ng); }
${lite ? `  vec4 na = nz(P.xz / 488.0), nb = nz(P.xz / 57.7);   // mailles de 61, 19, 6 et 19 m ; de 7, 2,2 et 0,74 m
  float n1 = na.g, n2 = na.r, n3 = na.b, n4 = nz(P.xz / 2640.0).r, n0 = nb.g;`
    : '  float n1 = vnoise(P.xz / 19.0), n2 = vnoise(P.xz / 61.0), n3 = vnoise(P.xz / 6.3), n4 = vnoise(P.xz / 330.0 + 3.7), n0 = vnoise(P.xz / 2.3);'}
  float w[9];
  w[0] = vW0.x; w[1] = vW0.y; w[2] = vW0.z; w[3] = vW0.w; w[4] = vW1.x; w[5] = vW1.y; w[6] = vW1.z; w[7] = vW1.w; w[8] = 0.0;
  float sl = sqrt(max(0.0, 1.0 - N.y * N.y)) / max(N.y, 0.05);   // pente (tangente)
  float relief = smoothstep(0.03, 0.25, abs(big) + abs(cav));    // versants érodés (nul près de la route)
  float str = sl > 0.3 || w[4] > 0.01 ? ${lite ? 'strataL(P, na, n4, dist)' : 'strata(P, n4, length(vec2(dpx.y, dpy.y)))'} : 0.0;
  // bandes propres : l'herbe jaunit par plaques, la terre se montre sur les bosses
  float vg = w[0] + w[1], gs = w[0] / max(vg, 1e-3), mixd = smoothstep(0.03, 0.25, gs) * step(vStripe, 0.5);
  float green = smoothstep(0.18, 0.82, 0.45 * n1 + 0.35 * n3 + 0.20 * n2 - 0.22 * cav + 0.45 * (n0 - 0.5));
  gs = clamp(gs + (green - 0.55) * 0.95 * mixd, 0.0, 1.0);
  w[0] = vg * gs; w[1] = vg - w[0];
  // plaques dénudées de l'herbe sèche : terre et cailloutis
  float bare = w[1] * mixd * smoothstep(0.50, 0.68, 0.45 * n0 + 0.35 * n3 + 0.20 * (1.0 - n1) + 0.10 * cav) * 0.85;
  w[1] -= bare; w[3] += bare * 0.55; w[8] += bare * (0.30 + 0.3 * sl); w[2] += bare * 0.10;
  // roche : là où la pente dépasse ce que l'herbe peut tenir ; les bancs durs ressortent, l'herbe s'accroche sur les vires
  float rk = smoothstep(0.70, 0.96, sl + (n1 - 0.5) * 0.28 + str * 0.22 + cav * 0.16);
  float gentle = w[4] * relief * smoothstep(0.80, 0.52, sl + str * 0.12 + (n3 - 0.5) * 0.25);
  float up = smoothstep(uTree - 60.0, uTree + 420.0, P.y + (n2 - 0.5) * 260.0);
  w[4] -= gentle;
  w[1] += gentle * (0.42 + 0.2 * up); w[0] += gentle * (0.46 - 0.3 * up); w[8] += gentle * 0.35 * up;
  for (int i = 0; i < 9; i++) w[i] *= 1.0 - rk;
  w[4] += rk;
  // éboulis : couloirs et pied des parois, entre 25 et 40° ; pierrier d'altitude
  float sc = relief * smoothstep(0.36, 0.55, sl) * (1.0 - smoothstep(0.74, 0.98, sl)) * smoothstep(0.02, -0.42, big + 0.35 * cav + (n1 - 0.5) * 0.3) * (0.25 + 0.75 * up);
  sc = max(sc, up * relief * smoothstep(0.62, 0.85, n1 * 0.6 + n3 * 0.4 + up * 0.18) * (1.0 - rk) * 0.8);
  // au-dessus de la limite des arbres, plus de sous-bois ; l'alpage se dégarnit vers le haut
  float fo = w[2] * up; w[2] -= fo; w[1] += fo * 0.6; w[0] += fo * 0.4;
  for (int i = 0; i < 8; i++) w[i] *= 1.0 - sc;
  w[8] += sc;
  // neige éternelle : descend dans les couloirs, ne tient pas sur les parois ; neige fraîche sur ce qui regarde le ciel
  float sn = smoothstep(-70.0, 90.0, P.y - uSnowLine + (n2 - 0.5) * 240.0 - big * 330.0 * relief) * smoothstep(1.35, 0.80, sl + str * 0.2 - 0.25 * max(-cav, 0.0));
  float fresh = uSnow * smoothstep(1.15, 0.55, sl + (n3 - 0.5) * 0.3 + max(cav, 0.0) * 0.4) * (0.78 + 0.35 * n1);
  sn = clamp(max(sn, fresh), 0.0, 1.0);
  for (int i = 0; i < 9; i++) if (i != 5) w[i] *= 1.0 - sn;
  w[5] = max(w[5], sn);
${lite && ANIME ? ANIME_GROUND : (lite ? LAYERS_2 : LAYERS_3) + `  // strates de la montagne : bancs clairs et sombres, l'arête d'un banc accroche la lumière
  alb *= 1.0 + wr * clamp(str, -0.55, 0.55) * 0.70 * smoothstep(0.35, 0.8, sl);
  if (wr > 0.02 && sl > 0.5) {
    // fractures raides, pans plus clairs (éboulement récent) ou plus sombres (ruissellement) : la paroi se lit en blocs
${lite ? `    vec3 ck = textureLod(uNz, vec2(P.x + 0.8 * P.z + 9.0 * n0, P.y / 3.4 + 3.0 * nb.r) / 390.0, max(0.0, log2(dist * 0.001))).rgb;
    float c1 = abs(ck.g - 0.5), c2 = abs(ck.b - 0.5), pan = ck.r, aa1 = clamp(1.0 - dist / 1600.0, 0.0, 1.0), aa2 = clamp(1.0 - dist / 420.0, 0.0, 1.0);`
    : `    vec3 F = P + 5.0 * (vnoise3(P / 13.0) - 0.5);
    float c1 = abs(vnoise3(F / vec3(15.0, 52.0, 15.0)) - 0.5), c2 = abs(vnoise3(F / vec3(5.2, 15.0, 5.2) + 11.0) - 0.5), pan = vnoise3(F / vec3(26.0, 40.0, 26.0) + 5.0), aa1 = clamp(1.0 - dist / 1600.0, 0.0, 1.0), aa2 = clamp(1.0 - dist / 420.0, 0.0, 1.0);`}
    float cr = smoothstep(0.050, 0.0, c1) * aa1 * 0.75 + smoothstep(0.045, 0.0, c2) * aa2 * 0.45, k = wr * smoothstep(0.5, 1.1, sl);
    alb *= 1.0 - 0.55 * min(cr, 1.0) * k; ao *= 1.0 - 0.45 * min(cr, 1.0) * k;
    alb *= 1.0 + k * (pan - 0.5) * 0.75;
    alb = mix(alb, alb * vec3(1.16, 0.99, 0.80), k * smoothstep(0.55, 0.75, pan));
  }
  alb = mix(alb, alb * vec3(1.10, 0.97, 0.82), wr * smoothstep(0.45, 0.8, n4) * 0.7);
  // mousse sur la roche à l'ombre et à l'humidité (creux, faces peu pentues, basse altitude)
  float moss = wr * (1.0 - up) * smoothstep(0.35, 0.9, N.y) * smoothstep(0.45, 0.75, n3 * 0.5 + n1 * 0.5 + (0.5 - hh) * 0.35) * (1.0 - sn);
  alb = mix(alb, vec3(0.050, 0.070, 0.022), moss * 0.55); rough = mix(rough, 0.92, moss);
  // forêt vue de loin : la cime des arbres remplace le sol, puis les arbres eux-mêmes
  float can = clamp(w[2] * 1.4, 0.0, 1.0) * smoothstep(uForestFar * 0.12, uForestFar * 0.55, dist);
  if (can > 0.01) {
    float cr = ${lite ? 'nb.r' : 'vnoise(P.xz / 7.0)'}, cb = ${lite ? 'nb.g' : 'vnoise(P.xz / 2.6 + 5.0)'};
    vec3 leaf = mix(vec3(0.020, 0.036, 0.013), vec3(0.052, 0.076, 0.022), 0.6 * n1 + 0.4 * cr);
    alb = mix(alb, leaf * (0.45 + 0.8 * cr * (0.6 + 0.4 * cb)), can * (1.0 - 0.8 * uSnow));
    n = normalize(n + can * 0.55 * vec3(cr - 0.5, 0.0, cb - 0.5)); rough = mix(rough, 0.95, can); ao = mix(ao, 0.75, can);
  }
  // variations lentes de teinte et de clarté : prés plus ou moins gras, creux humides plus verts, bosses plus sèches
  float mac = n2 * 0.45 + n1 * 0.35 + n4 * 0.2;
  alb *= mix(0.80 + 0.40 * mac, 0.62 + 0.76 * mac, wv);
  alb *= mix(1.0, ${lite ? 'mix(1.0, (0.66 + 0.72 * hh) * (0.72 + 0.56 * nb.b), 1.0 - smoothstep(110.0, 320.0, dist))' : 'tufts(P.xz, hh, dist)'} * (0.78 + 0.44 * n0), wv);
  alb *= mix(vec3(1.0), mix(vec3(0.86, 1.02, 0.86), vec3(1.14, 1.0, 0.86), n4 * 0.6 + n3 * 0.4 + cav * 0.25), wv * 0.7);
  // creux : moins de ciel
  ao *= mix(1.0, 0.62 + 0.38 * smoothstep(-0.75, 0.15, cav), relief);
  // sillons et rangs des champs (attribut de Bike3D : 1 labour, 2 vigne, 3 lavande, 4 tournesol, 5 citrouille ; +8 tourné de 90°)
  float sk = mod(vStripe, 8.0);
  if (sk > 0.5) {
    vec2 rd = vStripe > 7.5 ? vec2(-uRowDir.y, uRowDir.x) : uRowDir;
    float across = dot(P.xz, vec2(-rd.y, rd.x)) + 0.10 * (n3 - 0.5);
    float spacing = sk < 1.5 ? 0.62 : sk < 2.5 ? 3.2 : sk < 3.5 ? 2.6 : sk < 4.5 ? 0.8 : 2.4, ph = fract(across / spacing);
    // filtrage : quand un rang devient plus petit qu'un pixel, on le remplace par sa moyenne (pas de moiré au loin)
    float aaF = fwidth(across / spacing), fade = (1.0 - smoothstep(120.0, 600.0, dist)) * (1.0 - smoothstep(0.12, 0.45, aaF));
    float ridge = mix(0.5, 0.5 + 0.5 * cos(ph * 6.2831853), fade), slopeR = -sin(ph * 6.2831853) * 0.42 * fade;
    float bare = sk < 1.5 ? clamp(w[3] * 1.3, 0.12, 1.0) : 1.0;
    n = normalize(n + normalize(vec3(-rd.y, 0.0, rd.x)) * slopeR * (sk < 1.5 || sk > 3.5 ? bare : 0.35));
    if (sk < 1.5) { alb *= mix(1.0, 0.78 + 0.34 * ridge, bare); ao *= mix(1.0, 0.75 + 0.25 * ridge, bare); }
    else if (sk < 2.5) alb = mix(alb, uVineRow, smoothstep(0.82, 0.95, ridge) * 0.75);
    else if (sk < 3.5) {
      // lavande : buissons en boule serrés sur le rang. Le rayon visuel traverse le relief du rang (0,6 m) : vus de biais, les rangs se
      // cachent l'un l'autre ; épis violets sur le dessus, feuillage gris-vert dessous, terre claire entre deux
      vec2 pr = vec2(-rd.y, rd.x); float al = dot(P.xz, rd), va = dot(V.xz, pr) / max(V.y, 0.06), vl = dot(V.xz, rd) / max(V.y, 0.06), z = 0.0, hr = 0.0, xr = 0.0, a2 = al, near3 = 1.0 - smoothstep(90.0, 220.0, dist);
      for (int k = 0; k < 14; k++) {
        z = 0.62 * (1.0 - (float(k) + 0.5) / 14.0);
        float xa = across + va * z, row = floor(xa / spacing + 0.5); a2 = al + vl * z; xr = xa - row * spacing;
        float bush = abs(fract(a2 / 0.85 + h11(row) * 7.0) - 0.5), wd = 0.66 + 0.16 * vnoise(vec2(a2 * 0.8, row * 3.1)) - 0.55 * bush * bush;
        hr = 0.62 * sqrt(max(0.0, 1.0 - xr * xr / (wd * wd))) * (0.80 + 0.35 * vnoise(vec2(a2 * 7.0, xa * 7.0)));
        if (hr >= z) break;
      }
      float on = step(z, hr) * step(0.02, hr), top = smoothstep(0.12, 0.45, hr), sp = vnoise(vec2(a2 * 16.0, xr * 16.0));
      vec3 leaf = mix(vec3(0.050, 0.062, 0.036), vec3(0.105, 0.118, 0.080), sp), fl = mix(vec3(dot(uLavender, vec3(0.33))), uLavender, 0.68) * mix(0.35, 1.25, sp) * mix(vec3(0.9, 0.95, 1.0), vec3(1.2, 0.95, 0.95), vnoise(vec2(al * 0.4, across * 0.3)));
      vec3 lav = mix(leaf, fl, top * smoothstep(0.38, 0.80, sp + 0.30 * top)) * (0.22 + 0.78 * top * top);
      float far3 = clamp(0.42 + 0.35 * abs(va) * 0.6 / spacing, 0.0, 0.92);
      alb = mix(mix(alb, mix(leaf, mix(vec3(dot(uLavender, vec3(0.33))), uLavender, 0.68), 0.5), far3), mix(alb * mix(0.62, 1.0, smoothstep(0.6, 1.2, abs(xr))), lav, on), near3);
      vec3 nb = normalize(vec3(pr.x * xr * 1.5, 0.75, pr.y * xr * 1.5) + 0.7 * vec3(sp - 0.5, 0.0, vnoise(vec2(xr * 15.0, a2 * 15.0)) - 0.5));
      n = normalize(mix(n, nb, on * near3)); rough = mix(rough, 0.85, on); ao *= mix(1.0, 0.55 + 0.45 * top, on * near3);
    }
    else if (sk < 4.5) alb = mix(alb, vec3(0.05, 0.08, 0.02), smoothstep(0.4, 0.9, ridge) * 0.6);
    else alb = mix(alb, vec3(0.06, 0.09, 0.025), smoothstep(0.5, 0.9, ridge) * 0.5);
  }
  // pluie : le sol boit l'eau (plus sombre, plus saturé), les creux de la texture se remplissent, puis des flaques sur le plat
  if (uWet > 0.001) {
    float por = 1.0 - 0.45 * wr - w[5];
    alb *= mix(vec3(1.0), vec3(0.52, 0.54, 0.58), uWet * por);
    rough = mix(rough, max(0.22, rough * mix(0.62, 0.45, wr)), uWet * (1.0 - 0.5 * wv));
    float level = uWet * (smoothstep(0.56, 0.78, vnoise(P.xz * 0.21)) * smoothstep(0.955, 0.99, N.y) * clamp(w[7] + w[3] + w[6] + 0.25 * w[1], 0.0, 1.0)), film = smoothstep(hh - 0.02, hh + 0.10, level * 0.75);
    vec3 Nf = N;
    if (uRainT > 0.05 && film > 0.01 && dist < 30.0) { vec2 r = ripples(Q.xz, uTimeT) * 0.10 * min(1.0, uRainT * 1.6) * (1.0 - smoothstep(15.0, 30.0, dist)); Nf = normalize(N + vec3(r.x, 0.0, r.y)); }
    alb = mix(alb, alb * 0.55, film); rough = mix(rough, 0.05, film); n = normalize(mix(n, Nf, film)); ao = mix(ao, 1.0, film);
  }
  gAlb = alb; gRough = clamp(rough, 0.04, 1.0); gNorm = n; gAO = ao;
}
`}`;

export const GROUND_SHADE = GROUND_LAYERS + groundShade(false);
/** Sans ses fonctions : à placer après GROUND_LITE (js/mat-lite.js). */
export const GROUND_SHADE_LITE = half(groundShade(true), 'P V dist Q dpx dpy m Ng lg fuv rd across spacing ph aaF fade ridge pr al va vl near3 z hr xr a2 xa row bush wd on top sp leaf fl lav far3 nb na level r vWPos vLoc vMUv slopeR');
