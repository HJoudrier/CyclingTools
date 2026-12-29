/* Virtual Ride 3D Réaliste — occlusion ambiante et lumière indirecte en espace écran, dans une même recherche d'horizon (demi-résolution).
   Comme GTAO, l'hémisphère est découpé en tranches qui contiennent la direction de vue ; dans chacune, on marche des deux côtés dans la
   profondeur. Chaque échantillon a une épaisseur : il cache un secteur de la tranche (32 secteurs d'importance cosinus égale, un bit
   chacun) au lieu de tout ce qui est sous l'horizon — un poteau n'assombrit pas comme un mur. Les secteurs qu'un échantillon est le
   premier à cacher reçoivent sa lumière (un rebond) : ce que l'occlusion retire au ciel, la lumière indirecte le rend avec la couleur de
   l'objet, sans compter deux fois.
   Sorties : 0 = lumière indirecte reçue (rgb, luminance moyenne sur l'hémisphère), visibilité du ciel (a) ;
             1 = normale inclinée (direction moyenne du ciel visible, repère du monde, octaédrique, xy). */
import { HALF_READ } from './sl-common.js';
import { NOISE_GLSL } from './sl-noise.js';

/** aoTrace() écrit gl_FragColor et oBent. */
export const AO_GLSL = /* glsl */`
layout(location = 1) out highp vec4 oBent;
uniform sampler2D tColor;
uniform float uRadius, uGiMax;
vec2 octEnc(vec3 n) { n /= abs(n.x) + abs(n.y) + abs(n.z); vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0); return e * 0.5 + 0.5; }
int bits(uint x) {
  x = x - ((x >> 1) & 0x55555555u); x = (x & 0x33333333u) + ((x >> 2) & 0x33333333u);
  return int((((x + (x >> 4)) & 0x0F0F0F0Fu) * 0x01010101u) >> 24);
}
// secteurs entre deux bornes (0 à 1)
uint sector(float a, float b) {
  int i = int(floor(clamp(a, 0.0, 1.0) * 32.0 + 0.5)), n = int(floor(clamp(b, 0.0, 1.0) * 32.0 + 0.5)) - i;
  if (n <= 0) return 0u;
  return (n >= 32 ? 0xFFFFFFFFu : ((1u << uint(n)) - 1u)) << uint(min(i, 31));
}
void aoTrace() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  Half h = hRead(px);
  vec3 nw = mat3(uCamWorld) * h.n;
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
  oBent = vec4(octEnc(nw), 0.0, 1.0);
  if (h.kind == 0 || h.z > 700.0) return;
  ivec2 fp = hFull(px);
  vec2 uv = (vec2(fp) + 0.5) / uRes;
  float z = texelFetch(tLinZ, fp, 0).r;
  vec3 P = viewPos(uv, z), V = normalize(-P), N = h.n;
  P += N * z * 0.0015;                                       // la précision de la profondeur ne doit pas créer d'occlusion
  float rpx = min(uRadius * uProj[1][1] * 0.5 * uRes.y / z, 0.3 * uRes.y);
  if (rpx < 3.0) return;
  vec2 xi = slNoise(px, 0.0);
  float thick = 0.18 + 0.02 * z, ao = 0.0, wsum = 0.0;
  vec3 gi = vec3(0.0), bent = vec3(0.0);
  for (int s = 0; s < SLICES; s++) {
    float phi = (float(s) + xi.x) / float(SLICES) * 3.14159265;
    vec2 w = vec2(cos(phi), sin(phi));
    vec3 D = vec3(w, 0.0), T = normalize(D - V * dot(D, V)), A = cross(T, V);
    vec3 np = N - A * dot(N, A);
    float nl = length(np);
    if (nl < 1e-3) continue;
    float gam = atan(dot(np, T), dot(np, V));               // angle de la normale projetée, compté depuis la vue
    uint occ = 0u;
    for (int k = 0; k < STEPS * 2; k++) {
      float sg = (k & 1) == 0 ? 1.0 : -1.0;
      float t = (float(k >> 1) + fract(xi.y + 0.5 * float(k & 1))) / float(STEPS);
      vec2 q = vec2(fp) + w * sg * (t * t * rpx + 1.5);
      ivec2 hp = ivec2(floor(q * 0.5));
      if (hp.x < 0 || hp.y < 0 || hp.x >= int(uHalf.x) || hp.y >= int(uHalf.y) || hp == px) continue;
      ivec2 f = hFull(hp);
      float zs = texelFetch(tLinZ, f, 0).r;
      if (zs > SKY_Z) continue;
      vec3 d = viewPos((vec2(f) + 0.5) / uRes, zs) - P, db = d - V * thick;
      float a0 = atan(dot(d, T), dot(d, V)) - gam, a1 = atan(dot(db, T), dot(db, V)) - gam;
      a0 = sin(clamp(a0, -1.5707963, 1.5707963)) * 0.5 + 0.5; a1 = sin(clamp(a1, -1.5707963, 1.5707963)) * 0.5 + 0.5;
      uint b = sector(min(a0, a1), max(a0, a1));
      // au-delà du rayon, l'occultation relève des ombres et des sondes : elle s'efface
      if (dot(d, d) > uRadius * uRadius * 4.0) continue;
      #if GI
      int nb = bits(b & ~occ);
      if (nb > 0) {
        Half g = hRead(hp);
        float face = smoothstep(0.0, 0.25, dot(g.n, -normalize(d)));
        vec3 c = max(texelFetch(tColor, f, 0).rgb, vec3(0.0));
        c *= min(1.0, uGiMax / max(lum(c), 1e-5));
        gi += c * (face * nl * float(nb) / 32.0);
      }
      #endif
      occ |= b;
    }
    uint fr = ~occ;
    ao += nl * float(bits(fr)) / 32.0;
    wsum += nl;
    for (int k = 0; k < 4; k++) {
      float a = gam + asin((float(k) * 8.0 + 4.0) / 16.0 - 1.0);
      bent += (T * sin(a) + V * cos(a)) * (nl * float(bits((fr >> uint(8 * k)) & 255u)));
    }
  }
  if (wsum <= 0.0) return;
  gl_FragColor = vec4(gi / wsum, ao / wsum);
  bent = dot(bent, bent) > 1e-6 ? normalize(bent) : N;
  oBent.xy = octEnc(mat3(uCamWorld) * bent);
}
`;

export const AO_FRAG = HALF_READ + NOISE_GLSL + AO_GLSL + 'void main() { aoTrace(); }';
