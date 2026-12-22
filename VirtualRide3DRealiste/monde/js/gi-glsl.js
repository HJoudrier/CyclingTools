/* Virtual Ride 3D Réaliste — shaders de l'illumination globale (js/gi.js) : lecture du champ de hauteur (js/heightfield.js), lecture des
   sondes (partagée par les matériaux et par les passes de calcul), éclairage des cases du sol, lancer de rayons des sondes.

   Sondes : 3 cascades de N × N colonnes (une tous les 4, 16 et 64 m) et 4 étages qui suivent le relief (hauteur au-dessus du sol, resserrée
   près de lui). Chaque sonde garde des harmoniques sphériques d'ordre 1 de la luminance reçue, en moyennes sur la sphère :
     m0 = moyenne(L), mx, my, mz = moyenne(L·d) (RVB) ; irradiance d'une surface de normale n ≈ π (m0 + 2 m·n), reconstruite par la formule
   non linéaire de Geomerics (jamais négative, contraste juste) ; et v = moyenne(V·d), V = 1 où le ciel est visible : direction moyenne du
   ciel (« normale inclinée ») et ouverture du cône, sin² θ = 4 |v|, pour occulter les reflets du ciel.
   Atlas : une seule texture 3D N × N × 48 ; profondeur = cascade × 16 + groupe × 4 + étage ; groupes : (m0, base du sol − référence),
   (mx, vx), (my, vy), (mz, vz). x et y s'enroulent (REPEAT) : une sonde garde sa place quand la fenêtre défile. */
import { HF_N } from './heightfield.js';

export const GI_CASCADES = 3, GI_LAYERS = 4;
/** Espacement des colonnes (m) et étages : hauteur = b + a (2^(1,5 k) − 1), k = 0 à 3. */
export const GI_SPACING = [4, 16, 64], GI_A = [1, 1.6, 4], GI_B = [0.7, 1.5, 4];
const DEPTH = GI_CASCADES * 4 * GI_LAYERS;

/** Lecture des sondes. Uniformes : tGi ; uGiC[3] (centre x, z de la fenêtre, espacement, altitude de référence) ; uGiN (colonnes) ; uGiOn. */
export const GI_READ = /* glsl */`
uniform highp sampler3D tGi;
uniform vec4 uGiC[${GI_CASCADES}];
uniform float uGiN, uGiOn;
const vec2 GI_AB[${GI_CASCADES}] = vec2[](${GI_SPACING.map((_, c) => `vec2(${GI_A[c].toFixed(2)}, ${GI_B[c].toFixed(2)})`).join(', ')});
struct GiSample { vec3 m0, mx, my, mz, sky; };
vec4 giTap(int c, float g, float lay, vec2 uv) { return texture(tGi, vec3(uv, (float(c) * 16.0 + g * 4.0 + lay + 0.5) / ${DEPTH.toFixed(1)})); }
void giCascade(int c, vec3 p, float w, inout GiSample s) {
  vec4 C = uGiC[c];
  vec2 uv = p.xz / (C.z * uGiN);
  float h = p.y - C.w - giTap(c, 0.0, 0.0, uv).a;                 // hauteur au-dessus du sol des sondes
  float lay = clamp(log2(max(h - GI_AB[c].y, 0.0) / GI_AB[c].x + 1.0) / 1.5, 0.0, 3.0);
  s.m0 += w * giTap(c, 0.0, lay, uv).rgb;
  vec4 X = giTap(c, 1.0, lay, uv), Y = giTap(c, 2.0, lay, uv), Z = giTap(c, 3.0, lay, uv);
  s.mx += w * X.rgb; s.my += w * Y.rgb; s.mz += w * Z.rgb;
  s.sky += w * vec3(X.a, Y.a, Z.a);
}
// sondes autour de p : renvoie le poids total (1 : couvert par les sondes, 0 : au-delà)
float giRead(vec3 p, out GiSample s) {
  s = GiSample(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
  float left = 1.0;
  for (int c = 0; c < ${GI_CASCADES}; c++) {
    vec4 C = uGiC[c];
    vec2 q = abs(p.xz - C.xy) / (C.z * uGiN * 0.5);
    float w = left * (1.0 - smoothstep(0.7, 0.92, max(q.x, q.y)));
    if (w > 0.004) { giCascade(c, p, w, s); left -= w; }
    if (left < 0.004) break;
  }
  float tot = 1.0 - left;
  if (tot > 0.004) { float k = 1.0 / tot; s.m0 *= k; s.mx *= k; s.my *= k; s.mz *= k; s.sky *= k; }
  return tot;
}
float giL1(float r0, vec3 r1, vec3 n) {
  if (r0 < 1e-7) return 0.0;
  float l = min(length(r1), r0 * 0.98), k = l / r0;
  float q = 0.5 + 0.5 * dot(r1, n) / max(length(r1), 1e-8);
  float a = (1.0 - k) / (1.0 + k);
  return r0 * (a + (1.0 - a) * (2.0 + 2.0 * k) * pow(max(q, 1e-4), 1.0 + 2.0 * k));
}
vec3 giIrradiance(GiSample s, vec3 n) {
  return 3.14159265 * vec3(giL1(s.m0.r, vec3(s.mx.r, s.my.r, s.mz.r), n), giL1(s.m0.g, vec3(s.mx.g, s.my.g, s.mz.g), n), giL1(s.m0.b, vec3(s.mx.b, s.my.b, s.mz.b), n));
}
vec3 giRadiance(GiSample s, vec3 d) { return max(s.m0 + 2.0 * (s.mx * d.x + s.my * d.y + s.mz * d.z), 0.15 * s.m0); }
// part du ciel visible dans la direction r, pour un lobe de rugosité rough
float giSkyVis(GiSample s, vec3 r, float rough) {
  float l = length(s.sky);
  float ct = sqrt(max(0.0, 1.0 - min(4.0 * l, 1.0)));             // cosinus du demi-angle du cône de ciel
  float w = 0.12 + 0.5 * rough;
  return smoothstep(ct - w, ct + 0.02, dot(r, s.sky) / max(l, 1e-5)) * min(1.0, 14.0 * l);
}
`;

/** Matériaux éclairés : l'irradiance des sondes remplace celle de la carte d'environnement ; les reflets du ciel sont occultés. */
export const GI_INDIRECT = /* glsl */`
#if defined(USE_ENVMAP) && defined(RE_IndirectDiffuse)
if (uGiOn > 0.5) {
  // le point lu s'écarte de la surface : un mur ou un talus ne prend pas la lumière de l'autre côté
  GiSample gs;
  float gw = giRead(gWorldPos + gWorldNormal * 0.6, gs);
  if (gw > 0.0) {
    iblIrradiance = mix(iblIrradiance, giIrradiance(gs, gWorldNormal), gw);
    vec3 gv = normalize(cameraPosition - gWorldPos);
    vec3 gr = normalize(mix(reflect(-gv, gWorldNormal), gWorldNormal, material.roughness * material.roughness));
    float vis = giSkyVis(gs, gr, material.roughness);
    radiance = mix(radiance, giRadiance(gs, gr), (1.0 - vis) * gw);
    #ifdef USE_CLEARCOAT
    vec3 gc = reflect(-gv, normalize(mat3(uCamWorldG) * geometryClearcoatNormal));
    clearcoatRadiance = mix(clearcoatRadiance, giRadiance(gs, gc), (1.0 - giSkyVis(gs, gc, material.clearcoatRoughness)) * gw);
    #endif
  }
}
#endif
`;

/** Lecture du champ de hauteur : uHfO[niveau] = première case x, z, taille d'une case, demi-largeur (0 : vide). */
const HF_READ = /* glsl */`
uniform highp sampler2D tHfA, tHfB;
uniform vec4 uHfO[2];
uniform float uHfTop;
const int HN = ${HF_N};
ivec2 hfTexel(int l, ivec2 c) { return ivec2((c.x & (HN - 1)) + l * HN, c.y & (HN - 1)); }
ivec2 hfCell(int l, vec2 xz) { return ivec2(floor(xz / uHfO[l].z)); }
bool hfIn(int l, vec2 xz) { vec2 q = xz / uHfO[l].z - uHfO[l].xy; return min(q.x, q.y) > 1.0 && max(q.x, q.y) < float(HN) - 1.0; }
vec4 hfA(int l, vec2 xz) { return texelFetch(tHfA, hfTexel(l, hfCell(l, xz)), 0); }
// altitude du sol, interpolée
float hfGround(int l, vec2 xz) {
  vec2 q = xz / uHfO[l].z - 0.5; ivec2 c = ivec2(floor(q)); vec2 f = q - floor(q);
  float a = texelFetch(tHfA, hfTexel(l, c), 0).r, b = texelFetch(tHfA, hfTexel(l, c + ivec2(1, 0)), 0).r;
  float d = texelFetch(tHfA, hfTexel(l, c + ivec2(0, 1)), 0).r, e = texelFetch(tHfA, hfTexel(l, c + ivec2(1, 1)), 0).r;
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}
// part de la lumière arrêtée par le feuillage entre deux points d'un rayon (le houppier occupe les trois quarts du haut)
float hfLeaf(vec4 A, float y, float dt) {
  float base = mix(A.r, A.a, 0.25);
  return A.b > 0.01 && y < A.a && y > base ? 1.0 - exp(-A.b * 0.22 * min(dt, 3.0 * (A.a - base))) : 0.0;
}
`;

/** Éclairage des cases du champ de hauteur (cache de radiance de surface) : soleil ombré, lumières locales proches, sondes de l'image
 *  précédente (rebonds suivants). Sortie : luminance renvoyée par le sol ou le toit (rgb), visibilité du soleil par le relief (a). */
export const GI_LIT_FRAG = HF_READ + GI_READ + /* glsl */`
uniform vec3 uLightDir, uLightColor;
uniform float uWet, uSnow;
uniform vec4 uGiL[16], uGiLc[16];   // lumières locales : position, portée ; intensité (rgb, direction vers le bas : a)
uniform float uGiLn;
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  int l = px.x >= HN ? 1 : 0; px.x -= l * HN;
  ivec2 o = ivec2(uHfO[l].xy), c = o + ((px - o) & (HN - 1));
  float cell = uHfO[l].z;
  vec4 A = texelFetch(tHfA, hfTexel(l, c), 0), B = texelFetch(tHfB, hfTexel(l, c), 0);
  if (A.r < -9000.0) { gl_FragColor = vec4(0.0); return; }
  vec3 p = vec3((float(c.x) + 0.5) * cell, A.r + A.g, (float(c.y) + 0.5) * cell);
  ivec2 lo = o, hi = o + HN - 1;
  float hx0 = texelFetch(tHfA, hfTexel(l, max(c - ivec2(1, 0), lo)), 0).r, hx1 = texelFetch(tHfA, hfTexel(l, min(c + ivec2(1, 0), hi)), 0).r;
  float hz0 = texelFetch(tHfA, hfTexel(l, max(c - ivec2(0, 1), lo)), 0).r, hz1 = texelFetch(tHfA, hfTexel(l, min(c + ivec2(0, 1), hi)), 0).r;
  vec3 n = A.g > 0.0 ? vec3(0.0, 1.0, 0.0) : normalize(vec3(hx0 - hx1, 2.0 * cell, hz0 - hz1));
  vec3 alb = B.rgb * B.rgb;
  alb *= mix(1.0, 0.6, uWet);
  alb = mix(alb, vec3(0.8, 0.82, 0.86), uSnow * smoothstep(0.45, 0.8, n.y) * step(B.a, 0.75));
  // soleil : rayon vers la lumière, pas croissants ; relief et maisons arrêtent, feuillages filtrent
  float vis = 1.0, leaf = 1.0;
  if (uLightColor.r + uLightColor.g > 1e-5) {
    float t = cell * 0.8, dt = t;
    vec3 q0 = p + n * (0.25 * cell);
    for (int i = 0; i < 18; i++) {
      vec3 q = q0 + uLightDir * t;
      if (q.y > uHfTop || vis < 0.01) break;
      int m = hfIn(0, q.xz) && t < 160.0 ? 0 : 1;
      if (!hfIn(m, q.xz)) break;
      vec4 S = hfA(m, q.xz);
      vis = min(vis, clamp((q.y - S.r - S.g) / (0.03 * t + 0.1) + 1.0, 0.0, 1.0));
      leaf *= 1.0 - hfLeaf(S, q.y, dt);
      dt = t * 0.32; t += dt;
    }
  }
  vec3 E = uLightColor * max(dot(n, uLightDir), 0.0) * vis * (0.06 + 0.94 * leaf);
  for (int i = 0; i < 16; i++) {
    if (float(i) >= uGiLn) break;
    vec3 d = uGiL[i].xyz - p; float d2 = max(dot(d, d), 1.0), r = uGiL[i].w; d /= sqrt(d2);
    float att = max(1.0 - d2 / (r * r), 0.0);
    E += uGiLc[i].rgb * mix(1.0, max(d.y, 0.0), uGiLc[i].a) * max(dot(n, d), 0.0) * att * att / d2;
  }
  GiSample s;
  if (giRead(p + n * 0.8, s) > 0.0) E += giIrradiance(s, n);
  gl_FragColor = vec4(alb * E * 0.31830989, vis);
}
`;

/** Lancer de rayons d'une cascade : un pixel par sonde (N·4 × N), 4 sorties (les 4 groupes), déjà mêlées à leur passé. */
export const giTraceFrag = (rays, cubeUv) => /* glsl */`
layout(location = 1) out highp vec4 gO1;
layout(location = 2) out highp vec4 gO2;
layout(location = 3) out highp vec4 gO3;
#define ENVMAP_TYPE_CUBE_UV
#define CUBEUV_TEXEL_WIDTH ${(1 / (3 * Math.max(Math.pow(2, cubeUv), 7 * 16))).toFixed(10)}
#define CUBEUV_TEXEL_HEIGHT ${(1 / Math.pow(2, cubeUv + 2)).toFixed(10)}
#define CUBEUV_MAX_MIP ${cubeUv.toFixed(1)}
#include <cube_uv_reflection_fragment>
` + HF_READ + GI_READ + /* glsl */`
uniform sampler2D tEnv, tLit;
uniform float uEnvI, uHyst, uSeed;
uniform int uCas;
uniform vec4 uWinO;               // première colonne (x, z) de la fenêtre, et celle de la mise à jour précédente (z, w)
uniform vec3 uLightDir, uLightColor, uLeaf;
const int RAYS = ${rays};
vec3 sky(vec3 d) { return textureCubeUV(tEnv, d, 0.35).rgb * uEnvI; }
void main() {
  int N = int(uGiN + 0.5);
  ivec2 px = ivec2(gl_FragCoord.xy);
  int lay = px.x / N; px.x -= lay * N;
  ivec2 o = ivec2(uWinO.xy), c = o + ((px - o) % N + N) % N;
  float sp = uGiC[uCas].z;
  vec2 xz = (vec2(c) + 0.5) * sp;
  int l = hfIn(0, xz) && uCas < 2 ? 0 : 1;
  float ground = hfGround(l, xz), y = ground + GI_AB[uCas].y + GI_AB[uCas].x * (exp2(1.5 * float(lay)) - 1.0);
  // sonde dans une maison : elle se déplace jusqu'à la case libre la plus proche
  vec4 A0 = hfA(l, xz);
  if (l == 0 && A0.g > 0.0 && y < A0.r + A0.g + 0.3) {
    for (int k = 0; k < 24; k++) {
      float a = float(k) * 0.7853982, r = 3.0 * float(k / 8 + 1);
      vec2 q = xz + r * vec2(cos(a), sin(a));
      vec4 A = hfA(l, q);
      if (y > A.r + A.g + 0.2) { xz = q; break; }
    }
  }
  vec3 p = vec3(xz.x, max(y, hfGround(l, xz) + 0.4), xz.y);
  int s0 = uCas * 16 + lay;
  vec4 H0 = texelFetch(tGi, ivec3(px, s0), 0), H1 = texelFetch(tGi, ivec3(px, s0 + 4), 0), H2 = texelFetch(tGi, ivec3(px, s0 + 8), 0), H3 = texelFetch(tGi, ivec3(px, s0 + 12), 0);
  ivec2 q = c - ivec2(uWinO.zw);
  bool fresh = q.x < 0 || q.y < 0 || q.x >= N || q.y >= N;
  vec3 amb = fresh ? sky(vec3(0.0, 1.0, 0.0)) : H0.rgb;           // lumière moyenne autour de la sonde : éclaire les feuillages
  // directions : spirale de Fibonacci, tournée d'une sonde à l'autre et d'une image à l'autre
  float rot = fract(52.9829189 * fract(dot(vec2(px) + float(lay) * 7.13, vec2(0.06711056, 0.00583715))) + uSeed) * 6.2831853;
  float jit = fract(uSeed * 1.7549 + 0.61803399 * float((px.x * 7 + px.y * 13 + lay * 5) & 63));
  vec3 m0 = vec3(0.0), mx = vec3(0.0), my = vec3(0.0), mz = vec3(0.0), v = vec3(0.0);
  for (int i = 0; i < RAYS; i++) {
    float z = 1.0 - 2.0 * (float(i) + jit) / float(RAYS), a = rot + float(i) * 2.39996323, r = sqrt(max(0.0, 1.0 - z * z));
    vec3 d = vec3(r * cos(a), z, r * sin(a));
    vec3 L = vec3(0.0); float T = 1.0, t = 0.5, dt = 0.5; bool hit = false;
    for (int k = 0; k < 22; k++) {
      vec3 g = p + d * t;
      if (g.y > uHfTop && d.y >= 0.0) break;
      int m = hfIn(0, g.xz) && t < 140.0 ? 0 : 1;
      if (!hfIn(m, g.xz)) break;
      vec4 A = hfA(m, g.xz);
      vec4 S = texelFetch(tLit, hfTexel(m, hfCell(m, g.xz)), 0);
      if (g.y < A.r + A.g) {
        vec3 R = S.rgb;
        if (A.g > 0.0 && g.y < A.r + A.g - 0.6) {
          // façade : enduit clair, éclairé par le soleil s'il lui fait face et par la lumière moyenne
          vec3 nw = -normalize(vec3(d.x, 0.0, d.z) + 1e-5);
          R = vec3(0.50, 0.44, 0.36) * (0.31830989 * uLightColor * max(dot(nw, uLightDir), 0.0) * S.a + amb);
        }
        L += T * R; hit = true; break;
      }
      float o1 = hfLeaf(A, g.y, dt);
      if (o1 > 0.0) {
        // feuillage traversé : il renvoie et laisse filtrer une lumière verte
        L += T * o1 * uLeaf * (uLightColor * S.a * 0.16 + amb);
        T *= 1.0 - o1;
        if (T < 0.03) { hit = true; break; }
      }
      dt = 0.4 * t + 0.3; t += dt;
    }
    if (!hit) { L += T * sky(d); if (d.y > 0.0) v += T * d; }
    m0 += L; mx += L * d.x; my += L * d.y; mz += L * d.z;
  }
  float k = 1.0 / float(RAYS), h = fresh ? 1.0 : uHyst;
  gl_FragColor = vec4(mix(H0.rgb, m0 * k, h), ground - uGiC[uCas].w);
  gO1 = mix(H1, vec4(mx, v.x) * k, h);
  gO2 = mix(H2, vec4(my, v.y) * k, h);
  gO3 = mix(H3, vec4(mz, v.z) * k, h);
}
`;
