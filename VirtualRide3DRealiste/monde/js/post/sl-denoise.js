/* Virtual Ride 3D Réaliste — débruitage des passes en espace écran, à la manière de SVGF : accumulation temporelle (image précédente
   reprojetée par les vitesses, refusée là où la profondeur ou la normale ne correspondent plus, ramenée vers les valeurs de l'image
   courante quand la scène a changé), variance estimée dans le temps, puis filtre « à trous » dont les poids suivent profondeur, normale
   et variance : plus une zone est stable, moins elle est floutée. */
import { HALF_READ } from './sl-common.js';
import { NOISE_GLSL } from './sl-noise.js';

const HISTORY = /* glsl */`
uniform sampler2D tGPrev;
uniform vec2 uHOPrev;
uniform mat4 uPrevCamWorld;
uniform float uReset;
// relit h0 et h1 de l'image précédente à l'uv p ; rend le poids valable (0 : zone découverte)
float history(vec2 p, vec3 nw, float zExp, float tol, sampler2D h0, sampler2D h1, out vec4 a, out vec4 b) {
  a = b = vec4(0.0);
  if (uReset > 0.5 || p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) return 0.0;
  vec2 q = (p * uRes - uHOPrev - 0.5) * 0.5, i = floor(q), f = q - i;
  float s = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    ivec2 c = ivec2(i + o);
    if (c.x < 0 || c.y < 0 || c.x >= int(uHalf.x) || c.y >= int(uHalf.y)) continue;
    Half g = hUnpack(texelFetch(tGPrev, c, 0));
    float w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 1e-3;
    if (g.kind == 0 || abs(g.z - zExp) > tol || dot(mat3(uPrevCamWorld) * g.n, nw) < 0.6) continue;
    a += texelFetch(h0, c, 0) * w; b += texelFetch(h1, c, 0) * w; s += w;
  }
  if (s < 0.02) return 0.0;
  a /= s; b /= s;
  return s;
}
`;

/** Occlusion et lumière indirecte. Sorties : 0 = signal accumulé ; 1 = normale inclinée (xy), second moment (z), âge (w, images). */
const AO_TEMPORAL = HALF_READ + HISTORY + /* glsl */`
layout(location = 1) out highp vec4 oAux;
uniform sampler2D tRaw, tRaw1, tHist, tHist1;
uniform float uLumRef, uMaxN;
float sig(vec4 c) { float y = lum(c.rgb); return c.a * 0.7 + y / (y + uLumRef); }
void aoAccum() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  Half h = hRead(px);
  vec4 c = texelFetch(tRaw, px, 0), b = texelFetch(tRaw1, px, 0);
  // valeurs isolées (bord d'objet mal résolu, éclat) : ramenées entre la deuxième plus faible et la deuxième plus forte des huit voisines
  vec2 lo = vec2(1.0), hi = vec2(0.0);
  for (int k = 0; k < 8; k++) {
    int j = k < 4 ? k : k + 1;
    vec4 q = texelFetch(tRaw, clamp(px + ivec2(j % 3, j / 3) - 1, ivec2(0), ivec2(uHalf) - 1), 0);
    float y = lum(q.rgb);
    if (q.a < lo.x) lo = vec2(q.a, lo.x); else lo.y = min(lo.y, q.a);
    if (y > hi.x) hi = vec2(y, hi.x); else hi.y = max(hi.y, y);
  }
  c.a = max(c.a, lo.y);
  c.rgb *= min(1.0, hi.y / max(lum(c.rgb), 1e-6));
  gl_FragColor = c; oAux = vec4(b.xy, sig(c) * sig(c), 1.0);
  if (h.kind == 0) return;
  vec2 uv = hUv(px);
  vec3 wp = worldPos(uv, h.z), nw = mat3(uCamWorld) * h.n;
  float zE = dot(vec4(uPrevViewProj[0].w, uPrevViewProj[1].w, uPrevViewProj[2].w, uPrevViewProj[3].w), vec4(wp, 1.0));
  float nv = max(-dot(h.n, normalize(viewPos(uv, 1.0))), 0.08);
  vec4 h0, h1;
  float s = history(uv - texelFetch(tVelocity, hFull(px), 0).xy, nw, zE, (h.kind == 3 ? 0.25 : 0.0) + h.z * (0.012 + 6.0 / (uHalf.y * nv)), tHist, tHist1, h0, h1);
  if (s <= 0.0) return;
  // boîte de variance des voisins : la trace d'un coureur qui passe s'efface en quelques images
  vec4 m1 = c, m2 = c * c;
  for (int k = 0; k < 8; k++) {
    int j = k < 4 ? k : k + 1;
    vec4 q = texelFetch(tRaw, clamp(px + (ivec2(j % 3, j / 3) - 1) * 2, ivec2(0), ivec2(uHalf) - 1), 0);
    m1 += q; m2 += q * q;
  }
  m1 /= 9.0;
  vec4 sd = sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) + vec4(vec3(0.02 * uLumRef), 0.02);
  vec4 hc = clamp(h0, m1 - sd, m1 + sd);
  float moved = abs(hc.a - h0.a) * 2.0 + abs(lum(hc.rgb) - lum(h0.rgb)) / (lum(h0.rgb) + uLumRef);
  float n = min(h1.w * (1.0 - 0.6 * clamp(moved, 0.0, 1.0)) + 1.0, uMaxN), k = 1.0 / n;
  gl_FragColor = mix(hc, c, k);
  float s1 = sig(c);
  oAux = vec4(mix(h1.xy, b.xy, k), mix(h1.z, s1 * s1, k), n);
}
`;

export const AO_TEMPORAL_FRAG = AO_TEMPORAL + 'void main() { aoAccum(); }';

/** Une passe du filtre à trous (uStep : écart des prises, en pixels de demi-résolution). */
const ATROUS = /* glsl */`
uniform sampler2D tIn, tAux;
uniform float uStep, uLumRef, uVarK;
float sig(vec4 c) { float y = lum(c.rgb); return c.a * 0.7 + y / (y + uLumRef); }
void atrous() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  Half h = hRead(px);
  vec4 c = texelFetch(tIn, px, 0);
  gl_FragColor = c;
  if (h.kind == 0) return;
  vec3 P = viewPos(hUv(px), h.z);
  float s0 = sig(c), var = 0.0, vw = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(px + ivec2(x, y), ivec2(0), ivec2(uHalf) - 1);
    vec4 a = texelFetch(tAux, q, 0);
    float g = float((2 - abs(x)) * (2 - abs(y))), s = sig(texelFetch(tIn, q, 0));
    // histoire courte : la variance dans le temps ne veut encore rien dire
    var += g * max(max(a.z - s * s, 0.0), a.w < 4.0 ? 0.06 : 0.0) ; vw += g;
  }
  float sd = sqrt(var / vw) * uVarK + 0.012;
  vec4 sum = c * 4.0; float ws = 4.0;
  float tol = 1.0 / (0.004 * h.z * uStep + 0.004);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    ivec2 q = px + ivec2(x, y) * int(uStep);
    if (q.x < 0 || q.y < 0 || q.x >= int(uHalf.x) || q.y >= int(uHalf.y)) continue;
    Half g = hRead(q);
    if (g.kind == 0) continue;
    vec4 v = texelFetch(tIn, q, 0);
    float w = float((2 - abs(x)) * (2 - abs(y)));
    w *= pow(max(dot(h.n, g.n), 0.0), 24.0);
    w *= exp(-abs(dot(h.n, viewPos(hUv(q), g.z) - P)) * tol - abs(sig(v) - s0) / sd);
    sum += v * w; ws += w;
  }
  gl_FragColor = sum / ws;
}
`;
export const ATROUS_FRAG = HALF_READ + ATROUS + 'void main() { atrous(); }';

/** Reflets : accumulation. Un reflet net se déplace comme son image derrière le miroir : l'historique est relu au point virtuel. */
const SSR_TEMPORAL = /* glsl */`
layout(location = 2) out highp vec4 oRefl;
layout(location = 3) out highp vec4 oRAux;
uniform sampler2D tSRaw, tSRaw1, tSHist, tSHist1;
uniform float uSMaxN;
void reflAccum() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  Half h = hRead(px);
  vec4 c = texelFetch(tSRaw, px, 0), a = texelFetch(tSRaw1, px, 0);
  oRefl = c; oRAux = vec4(a.x, 1.0, 0.0, 1.0);
  if (h.kind == 0 || a.y < 0.5) return;
  vec4 m1 = vec4(0.0), m2 = vec4(0.0); float dist = 0.0, dw = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = clamp(px + ivec2(x, y), ivec2(0), ivec2(uHalf) - 1);
    vec4 v = texelFetch(tSRaw, q, 0);
    m1 += v; m2 += v * v;
    if (v.a > 0.05) { dist += texelFetch(tSRaw1, q, 0).x; dw += 1.0; }
  }
  dist = dw > 0.0 ? dist / dw : 0.0;
  vec2 uv = hUv(px);
  vec3 wp = worldPos(uv, h.z), nw = mat3(uCamWorld) * h.n;
  vec4 rw = vec4(uPrevViewProj[0].w, uPrevViewProj[1].w, uPrevViewProj[2].w, uPrevViewProj[3].w);
  float zE = dot(rw, vec4(wp, 1.0)), nv = max(-dot(h.n, normalize(viewPos(uv, 1.0))), 0.08);
  vec2 p = uv - texelFetch(tVelocity, hFull(px), 0).xy;
  // image virtuelle : le point touché, prolongé derrière la surface
  float mir = (1.0 - smoothstep(0.1, 0.4, h.rough)) * step(0.01, dist);
  if (mir > 0.0 && h.kind != 3) {
    vec4 v = uPrevViewProj * vec4(wp + normalize(wp - uCamPos) * dist, 1.0);
    p = mix(p, v.xy / v.w * 0.5 + 0.5, mir);
  }
  vec4 h0, h1;
  float s = history(p, nw, zE, (h.kind == 3 ? 0.25 : 0.0) + h.z * (0.02 + 10.0 / (uHalf.y * nv)), tSHist, tSHist1, h0, h1);
  if (s <= 0.0) return;
  m1 /= 9.0;
  vec4 sd = 1.25 * sqrt(max(m2 / 9.0 - m1 * m1, 0.0)) + 0.01;
  float n = min(h1.y + 1.0, uSMaxN);
  oRefl = mix(clamp(h0, m1 - sd, m1 + sd), c, 1.0 / n);
  oRAux = vec4(mix(h1.x, a.x, 1.0 / n), n, 0.0, 1.0);
}
`;
/** Les deux accumulations dans la même passe : sorties 0 et 1 comme AO_TEMPORAL_FRAG, 2 = reflets, 3 = leurs distance et âge. */
export const AO_SSR_TEMPORAL_FRAG = AO_TEMPORAL + SSR_TEMPORAL + 'void main() { aoAccum(); reflAccum(); }';

/** Reflets : lissage spatial, large si la surface est rugueuse, l'objet reflété loin ou l'historique court. */
const SSR_BLUR = /* glsl */`
layout(location = 1) out highp vec4 oRefl;
uniform sampler2D tSIn, tSAux;
void reflBlur() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  Half h = hRead(px);
  vec4 c = texelFetch(tSIn, px, 0), a = texelFetch(tSAux, px, 0);
  oRefl = c;
  if (h.kind == 0 || h.rough > 0.6) return;
  vec3 P = viewPos(hUv(px), h.z);
  float al = h.rough * h.rough;
  // demi-ouverture du lobe spéculaire, vue à la distance totale parcourue
  float r = al * 0.9 * a.x / (h.z + a.x) * uProj[1][1] * 0.5 * uHalf.y;
  r = clamp(r, 0.6, 14.0) * mix(1.8, 0.7, clamp(a.y / 12.0, 0.0, 1.0));
  float phi = slNoise(px, 5.0).x * 6.2831853, tol = 1.0 / (0.01 * h.z + 0.004);
  vec4 sum = c; float ws = 1.0;
  for (int k = 0; k < 8; k++) {
    float q = sqrt((float(k) + 0.5) / 8.0), t = float(k) * 2.399963 + phi;
    ivec2 i = ivec2(floor(gl_FragCoord.xy + vec2(cos(t), sin(t)) * q * r));
    if (i.x < 0 || i.y < 0 || i.x >= int(uHalf.x) || i.y >= int(uHalf.y)) continue;
    Half g = hRead(i);
    if (g.kind == 0) continue;
    float w = exp(-2.0 * q * q) * pow(max(dot(h.n, g.n), 0.0), mix(256.0, 24.0, h.rough)) * exp(-abs(dot(h.n, viewPos(hUv(i), g.z) - P)) * tol - abs(g.rough - h.rough) * 12.0);
    vec4 v = texelFetch(tSIn, i, 0);
    w /= 1.0 + 0.3 * lum(v.rgb);
    sum += v * w; ws += w;
  }
  oRefl = sum / ws;
}
`;
/** Premier filtre à trous de l'occlusion (sortie 0) et lissage des reflets (sortie 1), dans la même passe. */
export const ATROUS_SSR_FRAG = HALF_READ + NOISE_GLSL + ATROUS + SSR_BLUR + 'void main() { atrous(); reflBlur(); }';
