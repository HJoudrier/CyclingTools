/* Virtual Ride 3D Réaliste — reflets en espace écran, stochastiques (demi-résolution) : pour chaque pixel lisse, une direction est tirée
   dans le lobe GGX visible (VNDF, calottes sphériques) avec un bruit bleu, puis suivie dans la pyramide de profondeur (Hi-Z). Le tirage
   suit la rugosité : net sur une flaque, étiré et doux sur l'asphalte humide. Rien touché : confiance nulle, le reflet du ciel (carte
   d'environnement) déjà présent dans l'image reste en place.
   Sorties : 2 = lumière reflétée × confiance (rgb), confiance (a) ; 3 = distance du point touché (x, m), surface concernée (y). */
import { HALF_READ } from './sl-common.js';
import { NOISE_GLSL } from './sl-noise.js';
import { AO_GLSL } from './sl-ao.js';
import { HIZ_TRACE_GLSL } from './sl-trace.js';

export const SSR_ROUGH = 0.55;     // au-delà, le reflet du ciel flou suffit

/** Occlusion, lumière indirecte (sl-ao.js, sorties 0 et 1) et reflets (sorties 2 et 3) : même tampon lu, même résolution, une seule passe. */
export const AO_SSR_FRAG = HALF_READ + NOISE_GLSL + HIZ_TRACE_GLSL + AO_GLSL + /* glsl */`
layout(location = 2) out highp vec4 oRefl;
layout(location = 3) out highp vec4 oAux;
// demi-vecteur du lobe GGX visible, v dans le repère de la normale (z)
vec3 vndf(vec3 v, float a, vec2 xi) {
  vec3 w = normalize(vec3(a * v.xy, v.z));
  float phi = 6.2831853 * xi.x, z = (1.0 - xi.y) * (1.0 + w.z) - w.z, s = sqrt(clamp(1.0 - z * z, 0.0, 1.0));
  vec3 h = vec3(s * cos(phi), s * sin(phi), z) + w;
  return normalize(vec3(a * h.xy, max(h.z, 1e-4)));
}
void reflTrace() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  Half h = hRead(px);
  oRefl = vec4(0.0); oAux = vec4(0.0);
  if (h.kind == 0 || h.kind == 2 || h.rough > ${SSR_ROUGH.toFixed(2)} || h.z > 500.0) return;
  oAux.y = 1.0;
  ivec2 fp = hFull(px);
  float z = texelFetch(tLinZ, fp, 0).r;
  vec3 P = viewPos((vec2(fp) + 0.5) / uRes, z), V = normalize(-P), N = h.n;
  if (dot(N, V) < 0.02) N = normalize(N + V * (0.02 - dot(N, V)));
  vec3 X = normalize(abs(N.z) < 0.9 ? cross(N, vec3(0.0, 0.0, 1.0)) : cross(N, vec3(1.0, 0.0, 0.0))), Y = cross(N, X);
  vec2 xi = slNoise(px, 2.0);
  xi.y *= 0.75;                      // les tirages extrêmes du lobe apportent surtout du bruit
  vec3 H = vndf(vec3(dot(V, X), dot(V, Y), dot(V, N)), max(h.rough * h.rough, 1e-3), xi);
  vec3 L = reflect(-V, X * H.x + Y * H.y + N * H.z);
  if (dot(L, N) < 0.01) return;
  vec3 hit;
  if (!hizTrace(P + N * (0.004 + z * 0.0025), L, 600.0, SSR_STEPS, 0.35, hit)) return;
  // une face vue de dos n'est pas dans l'image : le point touché ne vaut rien
  Half g = hRead(ivec2(hit.xy * uRes * 0.5));
  if (g.kind == 0) return;
  float c = ssrEdge(hit.xy) * smoothstep(0.12, -0.05, dot(g.n, L)) * (1.0 - smoothstep(${(SSR_ROUGH - 0.15).toFixed(2)}, ${SSR_ROUGH.toFixed(2)}, h.rough));
  vec3 col = max(textureLod(tColor, hit.xy, 0.0).rgb, vec3(0.0));
  col *= min(1.0, uGiMax / max(lum(col), 1e-5));
  oRefl = vec4(col * c, c);
  oAux.x = hit.z;
}
void main() { aoTrace(); reflTrace(); }
`;
