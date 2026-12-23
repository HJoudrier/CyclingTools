/* Virtual Ride 3D Réaliste — accumulation temporelle à super-résolution (GLSL). L'image est dessinée avec une gigue d'une fraction de
   pixel, à la résolution de rendu ; l'historique, lui, est à la résolution de SORTIE. Pour chaque pixel de sortie :
     - les 9 pixels de rendu voisins, pondérés par leur distance réelle (gigue comprise), donnent l'image courante ;
     - le voisin le plus proche de la caméra donne la vitesse (bords nets des coureurs) ; le ciel est reprojeté par la caméra ;
     - l'historique est relu par un filtre de Catmull-Rom (il ne se brouille pas en avançant), puis ramené dans la boîte de variance
       des voisins (YCoCg) : une couleur qui n'existe plus ne traîne pas ;
     - il est écourté là où il ne vaut rien : zone découverte (la profondeur d'avant était devant, ou l'objet d'avant ne
       bougeait pas de même), pluie, eau et particules (sans vitesse), feuillage.
   L'historique est rangé en valeurs comprimées c / (1 + max(c)) : les points brillants isolés n'explosent pas. RCAS_FRAG rend
   l'image linéaire, avec une netteté adaptée au contraste local (AMD FSR 1, RCAS). LITE (qualité moyenne) : historique
   bilinéaire, pas d'historique de profondeur ni de vitesse. */
import { GBUFFER_READ, DEPTH_READ } from '../gbuffer.js';
import { EXPOSURE_GLSL } from './exposure.js';

export const TAA_FRAG = GBUFFER_READ + DEPTH_READ + EXPOSURE_GLSL + /* glsl */`
#ifndef LITE
layout(location = 1) out highp vec4 oDepth;
uniform sampler2D tHistZ;
#endif
uniform sampler2D tColor, tHist, tOpaque;
uniform vec2 uOut;        // résolution de sortie (px)
uniform float uReset, uRatio, uFall;
varying vec2 vUv;
vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 fromY(vec3 c) { float t = c.x - c.z; return vec3(t + c.y, c.x + c.z, t - c.y); }
vec4 history(vec2 uv) {
#ifdef LITE
  return textureLod(tHist, uv, 0.0);
#else
  // Catmull-Rom en 5 lectures bilinéaires (les coins, presque nuls, sont négligés)
  vec2 p = uv * uOut, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, t0 = (c - 1.0) / uOut, t3 = (c + 2.0) / uOut, t12 = (c + w2 / w12) / uOut;
  vec4 m = textureLod(tHist, t12, 0.0);
  vec3 s = m.rgb * (w12.x * w12.y) + textureLod(tHist, vec2(t12.x, t0.y), 0.0).rgb * (w12.x * w0.y) + textureLod(tHist, vec2(t0.x, t12.y), 0.0).rgb * (w0.x * w12.y)
    + textureLod(tHist, vec2(t3.x, t12.y), 0.0).rgb * (w3.x * w12.y) + textureLod(tHist, vec2(t12.x, t3.y), 0.0).rgb * (w12.x * w3.y);
  float w = w12.x * w12.y + w12.x * (w0.y + w3.y) + w12.y * (w0.x + w3.x);
  return vec4(clamp(s / w, 0.0, 0.9995), m.a);
#endif
}
void main() {
  float K = exposureK();
  vec2 p = (vUv + uJitter * 0.5) * uRes, c0 = floor(p);
  ivec2 lim = ivec2(uRes) - 1, i0 = ivec2(c0), iz = i0;
  vec3 m1 = vec3(0.0), m2 = vec3(0.0), sharp = vec3(0.0), wide = vec3(0.0);
  float ws = 0.0, ww = 0.0, zc = 1e9, z0 = 1e9, n = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(i0 + ivec2(x, y), ivec2(0), lim);
    vec3 c = toY(squash(min(texelFetch(tColor, q, 0).rgb * K, vec3(400.0))));
    vec2 d = c0 + vec2(x, y) + 0.5 - p;
    float d2 = dot(d, d), a = exp(-2.29 * d2 * uRatio * uRatio), b = exp(-2.29 * d2);
    m1 += c; m2 += c * c; n += 1.0;
    sharp += c * a; ws += a; wide += c * b; ww += b;
    float z = texelFetch(tLinZ, q, 0).r;
    if (z < zc) { zc = z; iz = q; }
    if (x == 0 && y == 0) z0 = z;
  }
  m1 /= n; wide /= ww;
  vec3 sig = sqrt(max(m2 / n - m1 * m1, vec3(0.0)));
  // déplacement du pixel depuis l'image précédente
  vec2 tz = (vec2(iz) + 0.5) / uRes;
  int kind = int(texelFetch(tNormal, iz, 0).a * 3.0 + 0.5);
  vec4 pc = uPrevViewProj * vec4(worldPos(tz, zc), 1.0);
  vec2 vel = zc < SKY_Z && kind != 0 ? texelFetch(tVelocity, iz, 0).xy : tz - uJitter * 0.5 - (pc.xy / pc.w * 0.5 + 0.5);
  vec2 huv = vUv - vel;
  float px = length(vel * uOut);
  bool lost = uReset > 0.5 || any(lessThan(huv, vec2(0.0))) || any(greaterThan(huv, vec2(1.0)));
  vec4 h = history(huv);
  vec3 hy = toY(h.rgb);
  // boîte de variance : large pour une image fixe (les détails fins ne scintillent pas), serrée dès que ça bouge
  vec3 ext = sig * mix(1.6, 1.05, smoothstep(0.0, 3.0, px)) + 0.002;
  vec3 off = hy - m1, r = abs(off) / ext;
  float over = max(r.x, max(r.y, r.z));
  hy = m1 + off / max(over, 1.0);
  // longueur de l'historique (nombre d'images qui comptent)
  float N = kind == 2 ? 8.0 : mix(14.0, 8.0, smoothstep(1.0, 8.0, px));
  vec3 co = toY(squash(min(texelFetch(tOpaque, i0, 0).rgb * K, vec3(400.0)))), cc = toY(squash(min(texelFetch(tColor, i0, 0).rgb * K, vec3(400.0))));
  N = mix(N, uFall > 0.0 ? 0.6 : 4.0, smoothstep(0.02, 0.15, abs(co.x - cc.x) + abs(co.y - cc.y) + abs(co.z - cc.z)));   // transparents ; un flocon, qui n'est là qu'une image, doit compter tout de suite
  float len = min(h.a, N);
#ifndef LITE
  // zone découverte : ce qui était là avant était nettement plus près
  vec4 p0 = uPrevViewProj * vec4(worldPos((c0 + 0.5) / uRes, z0), 1.0);
  ivec2 hq = ivec2(huv * uOut - 0.5), hl = ivec2(uOut) - 1;
  float hz = max(max(texelFetch(tHistZ, clamp(hq, ivec2(0), hl), 0).r, texelFetch(tHistZ, clamp(hq + ivec2(1, 0), ivec2(0), hl), 0).r),
    max(texelFetch(tHistZ, clamp(hq + ivec2(0, 1), ivec2(0), hl), 0).r, texelFetch(tHistZ, clamp(hq + 1, ivec2(0), hl), 0).r));
  float hidden = smoothstep(0.08, 0.2, log2(max(p0.w, 0.01)) - hz);
  len *= 1.0 - 0.9 * hidden * smoothstep(1.0, 1.8, over);
  // autre surface : ce qui était là avant ne bougeait pas comme lui (la route derrière une roue suivie par la caméra)
  vec2 vh = texelFetch(tHistZ, clamp(ivec2(huv * uOut), ivec2(0), hl), 0).yz * 64.0, vn = vel * uOut;
  len *= 1.0 - smoothstep(0.4, 0.75, length(vn - vh) / (length(vn) + length(vh) + 2.0));
  oDepth = vec4(log2(max(z0, 0.01)), vn / 64.0, 1.0);
#endif
  if (lost) len = 0.0;
  // une image sans échantillon tombé dans ce pixel compte peu ; sans passé, on se contente des voisins
  float conf = clamp(ws, 0.02, 1.0);
  float fine = smoothstep(0.0, 3.0, len) * smoothstep(0.02, 0.2, ws);
#ifdef LITE
  if (kind == 3) fine *= 1.0 - 0.8 * smoothstep(1.0, 5.0, px);   // rayons et pneus qui tournent : sans vitesse d'historique, le filtre large évite l'escalier
#endif
  vec3 cur = mix(wide, sharp / max(ws, 1e-4), fine);
  float a = len < 0.5 ? 1.0 : conf / (len + conf);
  gl_FragColor = vec4(clamp(fromY(mix(hy, cur, a)), 0.0, 0.9995), min(len + conf, 14.0));
}
`;

export const RCAS_FRAG = /* glsl */`
uniform sampler2D tColor;
uniform float uSharp;
varying vec2 vUv;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), l = textureSize(tColor, 0) - 1;
  vec3 e = texelFetch(tColor, p, 0).rgb;
  vec3 b = texelFetch(tColor, clamp(p + ivec2(0, 1), ivec2(0), l), 0).rgb, d = texelFetch(tColor, clamp(p - ivec2(1, 0), ivec2(0), l), 0).rgb;
  vec3 f = texelFetch(tColor, clamp(p + ivec2(1, 0), ivec2(0), l), 0).rgb, h = texelFetch(tColor, clamp(p - ivec2(0, 1), ivec2(0), l), 0).rgb;
  // lobe négatif le plus fort qui ne fasse sortir aucun canal de l'intervalle de ses voisins
  vec3 mn = min(min(b, d), min(f, h)), mx = max(max(b, d), max(f, h));
  vec3 hitMin = min(mn, e) / (4.0 * mx + 1e-4), hitMax = (1.0 - max(mx, e)) / (4.0 * mn - 4.0);
  vec3 lobe3 = max(-hitMin, hitMax);
  float lobe = max(-0.1875, min(max(lobe3.r, max(lobe3.g, lobe3.b)), 0.0)) * uSharp;
  // moins de netteté sur un point isolé (bruit, reflet)
  float le = e.g + 0.5 * (e.r + e.b), lb = b.g + 0.5 * (b.r + b.b), ld = d.g + 0.5 * (d.r + d.b), lf = f.g + 0.5 * (f.r + f.b), lh = h.g + 0.5 * (h.r + h.b);
  float nz = clamp(abs(0.25 * (lb + ld + lf + lh) - le) / max(max(max(le, max(lb, ld)), max(lf, lh)) - min(min(le, min(lb, ld)), min(lf, lh)), 1e-4), 0.0, 1.0);
  lobe *= 1.0 - 0.5 * nz;
  vec3 c = clamp((lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0), 0.0, 0.9995);
  gl_FragColor = vec4(c / (1.0 - max(c.r, max(c.g, c.b))), 1.0);
}
`;
