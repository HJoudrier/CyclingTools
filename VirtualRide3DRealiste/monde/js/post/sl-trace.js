/* Virtual Ride 3D Réaliste — lancer de rayons dans la profondeur de l'image (reflets, ombres de contact, eau). Deux morceaux de GLSL à
   insérer après DEPTH_READ (js/gbuffer.js), sans autre uniforme que ceux de engine.shared :

   SSR_TRACE_GLSL — marche régulière à l'écran dans tLinZ, puis affinage par dichotomie. Pour l'eau et tout ce qui veut un reflet simple.
     bool ssrTrace(vec3 o, vec3 d, float dMax, int pas, float bruit, float epais, out vec3 hit)
       o      départ (m, repère de vue) : le décaler un peu le long de la normale ;
       d      direction unitaire (repère de vue) ;
       dMax   longueur du rayon (m) ;
       pas    nombre d'échantillons (16 à 48) ;
       bruit  0 à 1, décale les pas : ign(gl_FragCoord.xy) ;
       epais  épaisseur supposée des objets touchés (m ; 0,3 près, elle grandit avec la distance) ;
       hit    xy : uv de l'écran au point touché, z : distance parcourue (m).
     Rend false si rien n'est touché (ciel, hors de l'écran, derrière un objet) : garder alors la carte d'environnement.
     float ssrEdge(vec2 uv) : confiance, 1 au centre, 0 au bord de l'écran.
     Exemple (repère de vue : P position, N normale) :
       vec3 hit; vec3 R = reflect(normalize(P), N);
       if (ssrTrace(P + N * 0.02, R, 800.0, 32, ign(gl_FragCoord.xy), 0.5, hit))
         refl = mix(refl, textureLod(tOpaque, hit.xy, 0.0).rgb, ssrEdge(hit.xy));   // tOpaque : image composée, brouillard compris

   HIZ_TRACE_GLSL — même usage, plus exact et plus sobre sur les longs rayons : parcours de la pyramide de profondeur (shared.tHiZ :
   au niveau n, la profondeur la plus proche de chaque bloc de 2^(n+1) pixels). La pyramide n'existe qu'en qualité haute et ultra.
     bool hizTrace(vec3 o, vec3 d, float dMax, int pas, float epais, out vec3 hit) */

export const SSR_TRACE_GLSL = /* glsl */`
#ifndef VR_SSR_TRACE
#define VR_SSR_TRACE
float ssrEdge(vec2 uv) { vec2 e = smoothstep(vec2(0.0), vec2(0.07, 0.1), min(uv, 1.0 - uv)); return e.x * e.y; }
// rayon projeté : a = (uv, 1/z) au départ, b = à l'arrivée, coupé au plan proche et au cadre de l'image ; 1/z varie linéairement à l'écran
bool ssrClip(vec3 o, vec3 d, float dMax, out vec3 a, out vec3 b) {
  if (o.z > -0.02) return false;
  if (o.z + d.z * dMax > -0.05) dMax = (-0.05 - o.z) / d.z;
  vec3 e = o + d * dMax;
  a = vec3(viewToUv(o), -1.0 / o.z);
  b = vec3(viewToUv(e), -1.0 / e.z);
  vec2 dl = b.xy - a.xy;
  vec2 lim = vec2(dl.x > 0.0 ? 1.0 - a.x : -a.x, dl.y > 0.0 ? 1.0 - a.y : -a.y);
  float t = 1.0;
  if (abs(dl.x) > 1e-6) t = min(t, lim.x / dl.x);
  if (abs(dl.y) > 1e-6) t = min(t, lim.y / dl.y);
  b = mix(a, b, max(t, 0.0));
  return t > 0.0;
}
// distance parcourue depuis o, d'après la profondeur du point touché (ou d'après l'écran si le rayon est presque parallèle à l'image)
float ssrLength(vec3 o, vec3 d, vec2 uv, float z) { return length(viewPos(uv, z) - o); }
bool ssrTrace(vec3 o, vec3 d, float dMax, int pas, float bruit, float epais, out vec3 hit) {
  vec3 a, b;
  hit = vec3(0.0);
  if (!ssrClip(o, d, dMax, a, b)) return false;
  float n = float(pas), t0 = 0.0, zp = 1.0 / a.z;
  for (int i = 0; i < pas; i++) {
    float t = (float(i) + bruit) / n;
    t = mix(t, t * t, 0.6);                      // pas serrés près du départ
    vec3 p = mix(a, b, t);
    float zr = 1.0 / p.z, zs = linZ(p.xy);
    if (zr > zs && min(zr, zp) < zs + epais * (1.0 + 0.02 * zs)) {
      float lo = t0, hi = t;
      for (int k = 0; k < 5; k++) { float m = 0.5 * (lo + hi); vec3 q = mix(a, b, m); if (1.0 / q.z > linZ(q.xy)) hi = m; else lo = m; }
      vec3 q = mix(a, b, hi);
      hit = vec3(q.xy, ssrLength(o, d, q.xy, 1.0 / q.z));
      return true;
    }
    t0 = t; zp = zr;
  }
  return false;
}
#endif
`;

export const HIZ_TRACE_GLSL = SSR_TRACE_GLSL + /* glsl */`
#ifndef VR_HIZ_TRACE
#define VR_HIZ_TRACE
uniform highp sampler2D tHiZ;
uniform float uHiZMax;                             // dernier niveau de la pyramide
bool hizTrace(vec3 o, vec3 d, float dMax, int pas, float epais, out vec3 hit) {
  vec3 a, b;
  hit = vec3(0.0);
  if (!ssrClip(o, d, dMax, a, b)) return false;
  vec3 dl = b - a;
  vec2 s = vec2(dl.x >= 0.0 ? 1.0 : 0.0, dl.y >= 0.0 ? 1.0 : 0.0);
  vec2 inv = 1.0 / vec2(abs(dl.x) < 1e-7 ? 1e-7 : dl.x, abs(dl.y) < 1e-7 ? 1e-7 : dl.y);
  int lv = 0, lvMax = int(uHiZMax);
  vec2 sz = vec2(textureSize(tHiZ, 0));
  // on quitte la cellule de départ pour ne pas toucher sa propre surface
  vec2 c0 = (floor(a.xy * sz) + s) / sz;
  vec2 tc = (c0 - a.xy) * inv;
  float t = min(tc.x, tc.y) + 1e-5;
  for (int i = 0; i < pas; i++) {
    if (t >= 1.0) return false;
    vec3 p = a + dl * t;
    sz = vec2(textureSize(tHiZ, lv));
    vec2 cell = floor(p.xy * sz);
    float zs = texelFetch(tHiZ, ivec2(min(cell, sz - 1.0)), lv).r;
    tc = ((cell + s) / sz - a.xy) * inv;
    float t1 = min(max(min(tc.x, tc.y), t) + 1e-6 + 0.02 / max(abs(dl.x) * sz.x, abs(dl.y) * sz.y), 1.0);
    float z0 = 1.0 / p.z, z1 = 1.0 / (a.z + dl.z * t1);
    if (max(z0, z1) < zs) { t = t1; lv = min(lv + 1, lvMax); continue; }   // le rayon passe devant tout le bloc
    if (lv > 0) { lv--; continue; }
    if (min(z0, z1) < zs + epais * (1.0 + 0.02 * zs)) {
      float th = abs(dl.z) > 1e-9 ? clamp((1.0 / zs - a.z) / dl.z, t, t1) : t;
      p = a + dl * th;
      hit = vec3(p.xy, ssrLength(o, d, p.xy, 1.0 / p.z));
      return true;
    }
    t = t1;                                        // derrière un objet mince : on continue
  }
  return false;
}
#endif
`;
