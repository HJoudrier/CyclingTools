/* Virtual Ride 3D Réaliste — shaders des particules. Sans état : chaque particule n'est écrite qu'à sa naissance (position, vitesse, heure),
   la carte graphique calcule ensuite sa trajectoire exacte à tout instant (traînée linéaire, pesanteur, vent, rebonds au sol). Elles sont
   éclairées par le soleil et le ciel, prises dans le brouillard et les ombres (nuages, relief, décor), et se fondent doucement dans le décor. */
import { SKY_LOOKUP, CLOUDS_GLSL, FOG_GLSL } from './atmosphere.js';
import { DEPTH_READ } from './gbuffer.js';
import { SHADOW_GLSL } from './shadows.js';
import { PLANCHE } from './vfx-fluid.js';

export const partVert = (nk) => DEPTH_READ + SHADOW_GLSL + SKY_LOOKUP + CLOUDS_GLSL + FOG_GLSL + /* glsl */`
attribute vec4 aP;      // position de naissance, heure
attribute vec4 aV;      // vitesse, durée de vie
attribute vec4 aT;      // taille de départ, d'arrivée, opacité, graine (0–1)
attribute vec4 aC;      // couleur (albédo ou luminance), nature
attribute float aSol;   // hauteur du sol sous la particule (m)
uniform vec4 uKA[${nk}], uKB[${nk}];   // (traînée, pesanteur, vent, agitation) ; (apparition, disparition, fondu, forme)
uniform vec3 uVentP, uAmbP;
uniform float uTimeV;
varying vec2 vQ;
varying vec3 vCol, vFogIn, vSol, vLum;
varying vec4 vX;        // opacité, vue par transparence du brouillard, fondu (m), âge (0–1)
varying float vZ;
varying vec3 vDirV;
flat varying float vForme, vGraine;
float hh(float x) { return fract(sin(x * 91.17) * 43758.5453); }
void main() {
  float t = uTimeV - aP.w, life = aV.w, a = t / life;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (a < 0.0 || a >= 1.0 || life <= 0.0) return;
  int ki = int(aC.w + 0.5);
  vec4 A = uKA[ki], B = uKB[ki];
  float seed = aT.w;
  vForme = B.w; vGraine = seed;
  vec3 p, v;
  if (B.w > 2.5 && B.w < 3.5) {
    // grain : trajectoire balistique avec quatre rebonds
    float y = aP.y, vy = aV.y, r = t, h = 1.0;
    for (int i = 0; i < 4; i++) {
      float th = (vy + sqrt(max(vy * vy + 2.0 * A.y * max(y - aSol, 0.0), 0.0))) / A.y;
      if (r < th) break;
      r -= th; y = aSol; vy = 0.38 * sqrt(max(pow(vy - A.y * th, 2.0), 0.0)); h *= 0.55;
      if (vy < 0.15) { vy = 0.0; r = 0.0; h = 0.0; break; }
    }
    float gl = 1.0 - exp(-1.6 * t);
    p = vec3(aP.x + aV.x * gl / 1.6, y + vy * r - 0.5 * A.y * r * r, aP.z + aV.z * gl / 1.6);
    p.y = max(p.y, aSol + aT.x * 0.5);
    v = vec3(aV.x, vy - A.y * r, aV.z);
  } else {
    // traînée linéaire : solution exacte
    vec3 vi = uVentP * A.z - vec3(0.0, A.y / A.x, 0.0);
    float ex = exp(-A.x * t);
    p = aP.xyz + vi * t + (aV.xyz - vi) * (1.0 - ex) / A.x;
    v = vi + (aV.xyz - vi) * ex;
    float s = seed * 40.0, m = A.w * smoothstep(0.0, 1.5, t);
    p += m * vec3(sin(t * 1.3 + s) + 0.5 * sin(t * 2.9 + s * 1.7), 0.5 * sin(t * 1.7 + s * 2.3), cos(t * 1.1 + s * 1.3) + 0.5 * sin(t * 3.1 + s * 0.7));
    if (B.w > 4.5) p += 0.22 * vec3(sin(t * 7.0 + s), sin(t * 9.0 + s * 2.0), cos(t * 8.0 + s * 3.0));
    if (B.w > 0.5) p.y = max(p.y, aSol + 0.006);     // confettis et feuilles se posent
  }
  float size = mix(aT.x, aT.y, 1.0 - pow(1.0 - a, 2.0));
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float z = -mv.z, alpha = aT.z * smoothstep(0.0, max(B.x, 1e-3), a) * (1.0 - smoothstep(1.0 - B.y, 1.0, a));
  vec2 q = position.xy;
  vec3 nW = vec3(0.0, 1.0, 0.0);
  vDirV = normalize(mv.xyz);
  if (B.w < 0.5) {
    float an = (hh(seed + 3.0) - 0.5) * 1.6 + (hh(seed + 5.0) - 0.5) * 0.5 * t, c = cos(an), s = sin(an);
    if (hh(seed + 1.0) < 0.5) q.x = -q.x;
    mv.xy += (mat2(c, s, -s, c) * position.xy) * size * 0.5;
    vQ = q;
    alpha *= smoothstep(0.35, 1.6, z) * min(1.0, 900.0 / (z * z) + 0.55);
  } else if (B.w < 1.5 || (B.w > 3.5 && B.w < 4.5)) {
    // goutte, étincelle : trait dans le sens du mouvement (temps de pose 1/60 s), jamais plus fin qu'un pixel
    vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz;
    vec2 d = vv.xy / max(length(vv.xy), 1e-3);
    float px = z / (uProj[1][1] * uRes.y * 0.5), w = max(size, px * 0.8);
    alpha *= min(1.0, size / w) ;
    mv.xy += vec2(-d.y, d.x) * q.x * w + d * q.y * (w + length(vv.xy) / 60.0 * 0.5);
    vQ = q;
    alpha *= smoothstep(0.25, 0.8, z);
  } else if (B.w < 2.5) {
    // lamelle : tournoie, éclairée des deux côtés
    float w1 = 5.0 + 6.0 * hh(seed + 2.0), pose = step(aSol + 0.02, p.y);
    float a1 = (t * w1 + seed * 30.0) * pose, a2 = seed * 50.0 + t * 1.7 * pose;
    vec3 X = vec3(cos(a2), 0.0, sin(a2)), Y = normalize(vec3(-sin(a2) * cos(a1), sin(a1) * pose, cos(a2) * cos(a1)));
    float px = z / (uProj[1][1] * uRes.y * 0.5), w = max(size, px * 0.9);
    alpha *= min(1.0, size / w);
    p += (X * q.x + Y * q.y * 1.25) * w * 0.5;
    nW = normalize(cross(X, Y));
    if (dot(nW, uCamPos - p) < 0.0) nW = -nW;
    mv = viewMatrix * vec4(p, 1.0);
    vQ = q;
  } else {
    float px = z / (uProj[1][1] * uRes.y * 0.5), w = max(size, px * 0.75);
    alpha *= min(1.0, size / w * 1.3);
    mv.xy += q * w * (B.w > 4.5 ? vec2(1.0 + 0.8 * abs(sin(t * 90.0)), 0.7) : vec2(1.0)) * 0.7;
    vQ = q;
  }
  vX = vec4(alpha, 1.0, B.z, a);
  vZ = z;
  gl_Position = projectionMatrix * mv;
  // lumière : ciel (moyenne de la voûte, plus le sol éclairé) et soleil, sous l'ombre des nuages, du relief et du décor ; brouillard calculé une fois par sommet
  float cs = cloudShadow(p) * reliefShadow(p) * csmShadowFast((viewMatrix * vec4(p, 1.0)).xyz), ouv = uCloudCover * uCloudCover;
  vec3 ciel = mix((0.55 * skyLut(vec3(0.0, 1.0, 0.0)) + 0.45 * skyLut(normalize(vec3(-uLightDir.x, 0.35, -uLightDir.z)))) * uSunE, uAmbP, ouv);
  vec3 sun = uLightColor * cs;
  vLum = ciel + sun * max(uLightDir.y, 0.0) * 0.03;
  if (B.w > 1.5 && B.w < 2.5) vLum += sun * (max(dot(nW, uLightDir), 0.0) + 0.35 * max(-dot(nW, uLightDir), 0.0)) / 3.1416;
  vSol = sun;
  vCol = aC.rgb;
  vec2 suv = gl_Position.xy / gl_Position.w * 0.5 + 0.5;
  vFogIn = applyFog(vec3(0.0), uCamPos, p, suv);
  vX.y = applyFog(vec3(1.0), uCamPos, p, suv).g - vFogIn.g;
}
`;

export const PART_FRAG = DEPTH_READ + /* glsl */`
uniform sampler2D tFumee;
uniform vec3 uLightDir;
varying vec2 vQ;
varying vec3 vCol, vFogIn, vSol, vLum;
varying vec4 vX;
varying float vZ;
varying vec3 vDirV;
flat varying float vForme, vGraine;
vec4 vignette(vec2 uv, float f) {
  float i = floor(f), k = fract(f);
  const float N = ${PLANCHE.N}.0;
  uv = clamp(uv, 0.006, 0.994);
  vec2 a = vec2(mod(i, N), floor(i / N)), j = vec2(mod(min(i + 1.0, N * N - 1.0), N), floor(min(i + 1.0, N * N - 1.0) / N));
  return mix(texture2D(tFumee, (a + uv) / N), texture2D(tFumee, (j + uv) / N), k);
}
void main() {
  float a = vX.x;
  vec3 c;
  if (vForme < 0.5) {
    vec4 s = vignette(vQ * 0.5 + 0.5, (0.06 + 0.88 * vX.w) * 62.0);
    a *= s.r;
    if (vX.z > 0.0) a *= clamp((linZ(gl_FragCoord.xy / uRes) - vZ) / vX.z, 0.0, 1.0);
    if (a < 0.003) discard;
    // bouffée : épaisseur éclairée de côté, ombrée vers le bas, translucide à contre-jour
    vec2 g = s.gb * 2.0 - 1.0;
    vec3 L = (uView * vec4(uLightDir, 0.0)).xyz, n = normalize(vec3(g, 0.75));
    float co = dot(vDirV, L), dif = 0.35 + 0.65 * clamp(dot(n, L) * 0.6 + 0.4, 0.0, 1.0);
    float av = (1.0 - 0.3844) / pow(1.3844 - 1.24 * co, 1.5) * 0.10;     // diffusion vers l'avant (g = 0,62)
    c = vCol * (vLum * (0.6 + 0.4 * s.a) + vSol * (0.318 * dif * s.a + av * (1.0 - 0.7 * s.r)));
  } else if (vForme < 1.5) {
    float w = (1.0 - vQ.x * vQ.x) * (1.0 - vQ.y * vQ.y);
    vec3 L = (uView * vec4(uLightDir, 0.0)).xyz;
    a *= w;
    // goutte : elle réfracte le ciel, et s'allume à contre-jour
    c = vCol * (vLum * 0.9 + vSol * (0.03 + 0.5 * pow(max(dot(vDirV, L), 0.0), 24.0)));
  } else if (vForme < 2.5) {
    float sil = vCol.g < 0.3 && vCol.b < 0.06 ? length(vQ * vec2(1.0 + 0.7 * vQ.y * vQ.y, 1.0)) : max(abs(vQ.x), abs(vQ.y));
    if (sil > 1.0) discard;
    c = vCol * vLum;
  } else if (vForme < 3.5) {
    float r = length(vQ);
    if (r > 1.0) discard;
    c = vCol * (vLum * (0.7 + 0.3 * vQ.y) + vSol * 0.22);
  } else if (vForme < 4.5) {
    a *= (1.0 - vQ.x * vQ.x) * (0.5 + 0.5 * vQ.y);
    c = vCol * mix(26.0, 5.0, vX.w) * vec3(1.0, 1.0 - 0.45 * vX.w, 1.0 - 0.8 * vX.w);
    a *= 0.15; c *= 1.0 / 0.15;                                          // surtout de la lumière ajoutée
  } else {
    a *= 1.0 - smoothstep(0.4, 1.0, length(vQ));
    vec3 L = (uView * vec4(uLightDir, 0.0)).xyz;
    c = vCol * (vLum + vSol * (0.06 + 0.9 * pow(max(dot(vDirV, L), 0.0), 10.0)));   // ailes translucides à contre-jour
  }
  // couleur prémultipliée
  gl_FragColor = vec4((c * vX.y + vFogIn) * a, a);
}
`;

/* ---------------------------------------------------------------- oiseaux au loin */

export const OISEAU_VERT = DEPTH_READ + SKY_LOOKUP + CLOUDS_GLSL + FOG_GLSL + /* glsl */`
attribute vec4 aVol;      // rayon du cercle, phase, hauteur, vitesse angulaire
attribute vec3 aAile;     // part d'aile (−1 gauche, 1 droite, 0 corps), battement (Hz), envergure
uniform vec3 uCentre;
uniform float uTimeV, uNightV;
varying vec3 vC;
varying float vA;
void main() {
  float an = aVol.y + uTimeV * aVol.w, r = aVol.x * (1.0 + 0.15 * sin(uTimeV * 0.13 + aVol.y * 5.0));
  vec3 c = uCentre + vec3(cos(an) * r, aVol.z + 4.0 * sin(uTimeV * 0.21 + aVol.y * 3.0), sin(an) * r * 0.75);
  float sg = sign(aVol.w);
  vec3 f = normalize(vec3(-sin(an), 0.0, cos(an) * 0.75)) * sg, d = vec3(-f.z, 0.0, f.x);
  // battements par séries, puis vol plané
  float serie = smoothstep(-0.1, 0.3, sin(uTimeV * 0.7 + aVol.y * 9.0)), bat = sin(uTimeV * aAile.y * 6.2832 + aVol.y * 20.0) * serie * 0.75 + 0.18;
  float w = abs(position.x), S = aAile.z;
  vec3 p = c + f * position.z * S + d * position.x * S * cos(bat * 0.8) + vec3(0.0, 1.0, 0.0) * (sin(bat) * w + position.y) * S;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vec3 ciel = skyLut(vec3(0.0, 1.0, 0.0)) * uSunE;
  vC = applyFog(vec3(0.05, 0.048, 0.045) * (ciel + uLightColor * 0.12), uCamPos, p, vec2(0.5));
  vA = 1.0 - smoothstep(0.4, 0.7, uNightV);
  gl_Position = projectionMatrix * mv;
}
`;
export const OISEAU_FRAG = 'varying vec3 vC; varying float vA; void main() { if (vA < 0.02) discard; gl_FragColor = vec4(vC, vA); }';
