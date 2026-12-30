/* Virtual Ride 3D Réaliste — matière des vélos : un seul matériau physique pour toutes les pièces, qui dessine chaque matière d'après le
   rang et les coordonnées posés sur les sommets (bike.js : STUFF, aTex) :
     - peinture à paillettes sous un vernis, inscriptions du cadre et des jantes ; carbone tissé (sergé) et aluminium brossé anisotropes ;
     - chaîne dont les maillons défilent avec le pédalier, dentures et perçages découpés au pixel, disques ventilés ;
     - pneu, guidoline enroulée, selle, bidons, écran du compteur (vitesse et cadence) ; boue et eau qui s'accumulent sous la pluie ;
     - le guidon, la fourche et les freins avant tournent avec la direction ; le bidon suit la main du coureur qui boit.
   À grande vitesse, les rayons cèdent la place à un voile (leur couverture moyenne), comme sur une photo : pas de roue qui semble tourner
   à l'envers. Comme pour les corps, un détail plus fin que le pixel s'efface. */
import * as THREE from 'three';
import { KIND } from './gbuffer.js';
import { NOISE } from './glsl.js';
import { STUFF as K } from './bike.js';
import { MOVE_BIKE } from './rider-build.js';
import { COL, BONE_FN, FADE, BUMP, flatNoise } from './rider-shading.js';

/** Pièces (rang de leur matrice de l'image précédente dans la texture des os). */
export const PIECE = { FRAME: 0, FRONT: 1, REAR: 2, CRANK: 3 };

const VERT_PARS = BONE_FN + MOVE_BIKE + /* glsl */`
attribute vec4 aMat;         // rugosité, métal, vernis, masque de peinture
attribute vec4 aTex;         // coordonnées de matière (xy), matière (+ 100 : tourne avec le guidon), complément
attribute vec4 aPaint;       // couleur du cadre ; w : fondu entre niveaux de détail
attribute vec4 aPaint2;      // couleur du liseré ; w : ligne de la texture des os + 256 × pièce
vec3 steerTurn(vec3 p, vec4 o, float a) {
  // axe de la direction : passe par (0, o.x, o.y), de vecteur (0, o.z, o.w)
  vec3 k = vec3(0.0, o.z, o.w), q = p - vec3(0.0, o.x, o.y); float c = cos(a), s = sin(a);
  return q * c + cross(k, q) * s + k * dot(k, q) * (1.0 - c) + vec3(0.0, o.x, o.y);
}
vec3 bikePoint(vec3 p, int y, int prev) {
  float st = mod(aTex.z, 100.0);
  if (aPaint2.w < 255.5) p = moveBike(p, aTex.z > 99.5, rowState(5, y).xy, rowState(14, y), rowState(15, y));      // le cadre seul : ni les roues ni le pédalier
  if (aTex.z > 99.5) p = steerTurn(p, rowState(5, y), rowState(2, y).z);
  if (st > ${K.BOTTLE - 0.5} && st < ${K.BOTTLE + 0.5}) p = (rowMat((${COL.BOTTLE} + prev * ${COL.PREV}) * 4, y) * vec4(p, 1.0)).xyz;
  return p;
}
`;
const VARY = /* glsl */`
varying vec4 vMat;
varying vec3 vTex;
varying vec3 vBp;
flat varying float vStuff;
flat varying vec4 vPaint;
flat varying vec4 vPaint2;
`;

const FRAG_PARS = VARY + BONE_FN + 'uniform float uFrameR, uTimeR, uWetB;\nuniform sampler2D uKit;\n' + FADE + BUMP + /* glsl */`
float kRough, kMetal, kCoat, kCoatR, kH, kAn, kAO; vec3 kT, kGlow;
// lignes de la planche : 2, WATTLAS ; 3 et suivantes, CARBON30… Dérivées prises hors du cadre aussi : sans elles, un pointillé clair en dessinait le bord
float word2(vec2 uv, float line) {
  vec2 k = vec2(1.0, -0.125), a = dFdx(uv) * k, b = dFdy(uv) * k, m = step(vec2(0.0), uv) * step(uv, vec2(1.0)); vec2 q = clamp(uv, vec2(0.01, 0.04), vec2(0.99, 0.96));
  return m.x * m.y * textureGrad(uKit, vec2(q.x, (line + 1.0 - q.y) / 8.0), a, b).r;
}
float digit(vec2 uv, float i) { if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0; vec2 c = vec2(mod(i, 8.0), floor(i / 8.0)); return texture(uKit, (c + vec2(uv.x, 1.0 - uv.y)) / 8.0).r; }
float number3(vec2 uv, float n) { float d = floor(uv.x * 3.0), v = d < 0.5 ? floor(n / 100.0) : d < 1.5 ? floor(mod(n, 100.0) / 10.0) : mod(floor(n), 10.0); if ((d < 0.5 && n < 100.0) || (d < 1.5 && n < 10.0)) return 0.0; return digit(vec2(fract(uv.x * 3.0), uv.y), v); }
// direction de la coordonnée x (fibres, brossage), en repère de vue
vec3 along(vec3 P, vec2 uv) { vec3 a = dFdx(P), b = dFdy(P); vec2 c = dFdx(uv), d = dFdy(uv); vec3 t = a * d.y - b * c.y; float l = length(t); return l > 1e-12 ? t / l * sign(c.x * d.y - d.x * c.y) : vec3(1.0, 0.0, 0.0); }
vec3 bikeSurface(vec3 base) {
  int row = int(mod(vPaint2.w, 256.0) + 0.5), s = int(mod(vStuff, 100.0) + 0.5);
  vec4 s0 = rowState(0, row), s2 = rowState(2, row), s3 = rowState(3, row);
  float px = length(fwidth(vBp)) * 0.6, speed = s3.z;
  vec3 c = vMat.w > 0.75 ? vPaint.rgb : vMat.w > 0.25 ? vPaint2.rgb : base;
  kRough = vMat.x; kMetal = vMat.y; kCoat = vMat.z; kCoatR = 0.06; kH = 0.0; kAn = 0.0; kAO = 1.0; kT = vec3(1.0, 0.0, 0.0); kGlow = vec3(0.0);
  vec2 q = vTex.xy; float w = max(px, 0.0003);
  if (s == ${K.PAINT} || s == ${K.LOGO}) {
    #ifndef LITE
    // paillettes : chacune penche à sa façon sous le vernis ; elles fondent en un satiné quand le pixel en couvre plusieurs
    float near = 1.0 - smoothstep(0.0004, 0.0016, px);
    float fl = h13(floor(vBp * 2600.0));
    kRough = mix(kRough, 0.16 + 0.5 * fl, near * 0.7); c *= 1.0 + near * 0.5 * (step(0.9, fl) - 0.1);
    #endif
    if (s == ${K.LOGO}) {
      // inscription sur les deux flancs du tube oblique, le haut des lettres vers le haut : elle monte vers la direction côté chaîne,
      // elle en descend de l'autre côté (q.x croît de la direction vers le pédalier)
      float right = cos(q.y) < 0.0 ? 1.0 : 0.0, h = sin(q.y) * vTex.z;
      vec2 uv = vec2((q.x - 0.13) / 0.36, h / 0.05 + 0.5);
      if (right < 0.5) uv.x = 1.0 - uv.x;
      float t = word2(uv, 2.0);
      c = mix(c, dot(c, vec3(0.33)) > 0.3 ? vec3(0.015) : vec3(0.86), t); kMetal *= 1.0 - t;
    }
  } else if (s == ${K.CARBON}) {
    // sergé 2 × 2 : mèches de 1,8 mm croisées ; chacune luit dans son sens
    #ifndef LITE
    vec2 g = vec2(q.x, q.y * max(vTex.z, 0.004)) / 0.0018; float f = 1.0 - smoothstep(0.25, 0.8, px / 0.0018);
    float warp = step(0.5, fract((floor(g.x) + floor(g.y)) * 0.25)), e = warp > 0.5 ? fract(g.y) : fract(g.x);
    c *= 1.0 + f * (0.5 * (warp - 0.5) - 0.5 * pow(abs(e - 0.5) * 2.0, 6.0));
    kAn = 0.7 * f; vec3 t = along(-vViewPosition, vec2(q.x, q.y * max(vTex.z, 0.004))); kT = warp > 0.5 ? t : cross(normalize(vNormal), t);
    kRough = 0.36;
    #endif
  } else if (s == ${K.BRUSHED}) {
    #ifndef LITE
    kAn = 0.65; kT = along(-vViewPosition, q.yx * vec2(max(vTex.z, 0.004), 1.0)); kRough = 0.3;
    c *= 0.94 + 0.12 * vnoise(vec2(q.x * 5200.0, q.y * 3.0)) * (1.0 - smoothstep(0.0002, 0.0008, px));
    #endif
  } else if (s == ${K.CHAIN}) {
    // maillons (pas de 12,7 mm) : plaques en forme de huit, axes, rouleaux ; ils avancent avec le pédalier
    float f = 1.0 - smoothstep(0.0011, 0.0034, px), u = (q.x + s2.w) / 0.0127, k = fract(u), h = sin(q.y) * vTex.z * 1.3, side = abs(cos(q.y)), outer = step(0.5, fract(u * 0.5));
    float d = min(k, 1.0 - k) * 0.0127, hh = 0.0043 - 0.0013 * smoothstep(0.0025, 0.006, d) - 0.0004 * (1.0 - outer);
    if (f > 0.02 && side > 0.5) {
      if (abs(h) > mix(0.0052, hh, f)) discard;
      float pin = 1.0 - smoothstep(0.0013, 0.0013 + w, length(vec2(d, h)));
      c *= mix(1.0, (outer > 0.5 ? 1.0 : 0.55) + 0.35 * pin, f); kH = f * (0.0005 * outer + 0.0004 * pin - 0.0003 * smoothstep(hh - 0.0008, hh, abs(h)));
    } else if (f > 0.02) { float roll = smoothstep(0.0036, 0.003, d); c *= mix(1.0, 0.25 + 0.75 * roll, f); }
    c *= mix(0.62, 1.0, f); kMetal = 0.95; c = mix(c, vec3(0.05, 0.04, 0.03), 0.25 + 0.5 * s3.x);
  } else if (s == ${K.TEETH}) {
    float n = floor(vTex.z), ro = fract(vTex.z), ph = q.y * n / 6.2832, t = abs(fract(ph) - 0.5) * 2.0, f = 1.0 - smoothstep(0.001, 0.003, px);
    float edge = ro - 0.0048 * f * smoothstep(0.35, 0.95, t);
    if (q.x > edge) discard;
    kAn = 0.5; kT = along(-vViewPosition, vec2(q.y * q.x, q.x));
    // usinage : évidements entre les branches, biseau, trous
    if (ro > 0.09) { float lip = seam2(q.x - 0.0925, 0.0009 + w); c *= 1.0 - 0.4 * lip; kH -= 0.0006 * lip; c = mix(c, vec3(0.5), 0.55 * smoothstep(edge - 0.0045, edge - 0.002, q.x)); }
    else if (ro > 0.03) { float a = fract(q.y * 5.0 / 6.2832), hole = step(0.3, a) * step(a, 0.75) * step(0.018, q.x) * step(q.x, ro - 0.011); if (hole > 0.5 && f > 0.4) discard; }
    c *= mix(0.8, 1.0, f); c = mix(c, vec3(0.04, 0.033, 0.025), 0.2 + 0.55 * s3.x);
  } else if (s == ${K.SPOKE}) {
    lodFade(1.0 - smoothstep(4.5, 7.5, speed));       // au-delà, le flou des rayons lancés (veilMaterial)
  } else if (s == ${K.ROTOR}) {
    // disque : piste de freinage percée, branches courbes vers le moyeu
    float ro = vTex.z, r = q.x, a = q.y;
    if (r < ro - 0.0155) {
      float t = (ro - 0.0155 - r) / (ro - 0.034), arm = abs(fract((a + 1.1 * t) * 6.0 / 6.2832) - 0.5) * r;
      if (r > 0.0185 && arm > 0.0034 - 0.001 * t && px < 0.003) discard;
      c = vec3(0.06); kMetal = 0.8;
    } else {
      float f = 1.0 - smoothstep(0.0008, 0.0026, px), k = a * 30.0 / 6.2832, col = floor(k), rr = ro - 0.0032 - mod(col, 3.0) * 0.0042;
      if (f > 0.35 && length(vec2((fract(k) - 0.5) * 6.2832 / 30.0 * r, r - rr)) < 0.00165) discard;
      c *= mix(0.86, 1.0, f);
    }
    kAn = 0.75; kT = along(-vViewPosition, vec2(a * r, r)); kRough = 0.26;
  } else if (s == ${K.TIRE}) {
    // bande de roulement lisse, filet, flanc marqué ; la gomme s'use et se salit
    float t = abs(q.y - 0.5) * 2.0, arc = q.x * vTex.z, f = 1.0 - smoothstep(0.0006, 0.002, px);
    kH = f * (0.00035 * step(0.32, t) * step(t, 0.52) * (sin((arc + (q.y > 0.5 ? 1.0 : -1.0) * t * 0.05) * 2100.0)) - 0.0004 * seam2((t - 0.56) * 0.03, 0.0006));
    c *= 1.0 + 0.55 * smoothstep(0.24, 0.1, t);
    float an = fract(q.x / 6.2832 * 4.0), side = q.y > 0.5 ? 1.0 - an : an;
    float wd = word2(vec2((side - 0.3) / 0.16, (0.8 - t) / 0.16 + 0.5), 2.0) * (1.0 - smoothstep(6.0, 12.0, speed));
    c = mix(c, vec3(0.5), wd * 0.8);
    c = mix(c, vec3(0.1, 0.09, 0.075), 0.25 * vnoise(vec2(arc * 40.0, t * 6.0)));
  } else if (s == ${K.TAPE}) {
    float u = (q.x + q.y * 0.0035) / 0.021, k = fract(u), f = 1.0 - smoothstep(0.001, 0.004, px);
    float e = smoothstep(0.0, 0.09, k); kH = f * (0.0009 * e * (1.0 - 0.35 * k) + 0.00018 * vnoise3(vBp * 900.0)); c *= 1.0 - f * 0.45 * (1.0 - e);
    c *= 1.0 - 0.5 * f * step(0.45, k) * step(k, 0.55) * step(0.75, fract(q.y * 6.0));
  } else if (s == ${K.SADDLE}) {
    float f = 1.0 - smoothstep(0.0006, 0.002, px);
    if (vTex.z > 0.5) { float g = seam2(q.y, 0.0085) * smoothstep(0.2, 0.32, q.x) * smoothstep(0.92, 0.78, q.x); kH -= 0.0045 * g; c *= 1.0 - 0.55 * g; kAO *= 1.0 - 0.4 * g; }
    kH += f * 0.00012 * vnoise3(vBp * 1300.0);
  } else if (s == ${K.RIM}) {
    // jante carénée : sa hauteur inscrite (bike.js, RIM_MM : rang en partie entière du rayon), carbone unidirectionnel
    float mm = floor(vTex.z);
    float an = fract(q.x / 6.2832 * 3.0), right = q.y > 0.5 ? 1.0 : 0.0, u = right > 0.5 ? an : 1.0 - an, t = abs(q.y - 0.5) * 2.0;
    float wd = word2(vec2((u - 0.28) / 0.44, 0.5 - (0.52 - t) / 0.42), 2.0 + mm) * step(0.5, mm);
    c = mix(c, vec3(0.62), wd * 0.9 * (1.0 - smoothstep(9.0, 16.0, speed)));
    c = mix(c, vec3(0.16), 0.35 * smoothstep(9.0, 16.0, speed) * step(0.3, t) * step(t, 0.75));
    kRough = 0.42;
  } else if (s == ${K.BOTTLE} || s == ${K.BOTTLE2}) {
    c = mix(c, s == ${K.BOTTLE} ? vPaint2.rgb * 0.9 + 0.01 : vPaint.rgb * 0.9 + 0.01, step(0.3, c.r) * smoothstep(0.0, 0.02, abs(q.y - 0.62) - 0.17) * step(q.y, 0.82));
    kRough = 0.38; kCoat = 0.2;
  } else if (s == ${K.SCREEN}) {
    if (vTex.z > 0.5) {
      // face du compteur : cadre noir, écran qui affiche la vitesse (km/h) et la cadence
      vec2 m = vec2(0.5 - q.y / 0.053, 0.5 + q.x / 0.086), k = (m - vec2(0.09, 0.14)) / vec2(0.82, 0.76);   // m : de gauche à droite, de bas en haut
      if (k.x > 0.0 && k.x < 1.0 && k.y > 0.0 && k.y < 1.0) {
        float ink = number3(vec2((k.x - 0.12) / 0.8, (k.y - 0.55) / 0.4), floor(s0.x * 3.6 + 0.5)) + number3(vec2((k.x - 0.4) / 0.52, (k.y - 0.2) / 0.27), floor(rowState(6, row).x + 0.5));
        ink = max(ink, seam2((k.y - 0.51) * 0.06, 0.0004) * 0.8);
        c = mix(vec3(0.42, 0.45, 0.42), vec3(0.02), clamp(ink, 0.0, 1.0)); kGlow = c * 0.012;
        if (k.y < 0.13) c = k.x < 0.72 ? vec3(0.03, 0.3, 0.1) : vec3(0.3);
      } else c = vec3(0.012);
      kRough = 0.2; kCoatR = 0.09;
    }
  } else if (s == ${K.CABLE}) kH = 0.0002 * sin(q.x * 5000.0) * (1.0 - smoothstep(0.0003, 0.0009, px));
  else if (s == ${K.RUBBER}) kH = 0.00016 * vnoise3(vBp * 1100.0) * (1.0 - smoothstep(0.0004, 0.0014, px));
  // poussière de la route, puis boue et gouttes : le bas du vélo et ce que les roues arrosent
  float low = s == ${K.TIRE} || s == ${K.RIM} || s == ${K.ROTOR} || s == ${K.SPOKE} ? 0.75 : smoothstep(0.75, 0.25, vBp.y);
  float d = s3.x * low * smoothstep(0.3, 0.75, vnoise3(vBp * 38.0) * 0.55 + vnoise3(vBp * 210.0) * 0.6);
  c = mix(c, vec3(0.085, 0.068, 0.05), d * 0.85); kRough = mix(kRough, 0.85, d); kMetal *= 1.0 - d; kCoat *= 1.0 - d; kAn *= 1.0 - d;
  if (uWetB > 0.01 && px < 0.002) { float dr = smoothstep(0.72, 0.84, vnoise3(vBp * vec3(300.0, 260.0, 300.0))) * uWetB * (1.0 - smoothstep(0.0006, 0.002, px)); kH += 0.0007 * dr; kCoat = max(kCoat, dr); }
  kRough *= 1.0 - 0.35 * uWetB;
  return c;
}
`;

const SEAM = 'float seam2(float d, float r) { return exp(-d * d / (r * r)); }\n';

/** Reflet étiré des métaux brossés et des fibres (GGX anisotrope), sinon le modèle physique de three.js. */
const LIGHT = /* glsl */`
void RE_Direct_Bike(const in IncidentLight l, const in vec3 gp, const in vec3 N, const in vec3 Vd, const in vec3 Nc, const in PhysicalMaterial m, inout ReflectedLight o) {
  if (kAn < 0.02) { RE_Direct_Physical(l, gp, N, Vd, Nc, m, o); return; }
  float nl = saturate(dot(N, l.direction)); vec3 ir = nl * l.color;
  float ncl = saturate(dot(Nc, l.direction));
  #ifdef USE_CLEARCOAT
  clearcoatSpecularDirect += ncl * l.color * BRDF_GGX_Clearcoat(l.direction, Vd, Nc, m);
  #endif
  vec3 H = normalize(l.direction + Vd), T = normalize(kT - N * dot(kT, N)), B = cross(N, T);
  float a = pow2(m.roughness), at = mix(a, 1.0, kAn * kAn), ab = max(a * (1.0 - 0.3 * kAn), 0.02);
  float th = dot(T, H), bh = dot(B, H), nh = dot(N, H), e = pow2(th / at) + pow2(bh / ab) + nh * nh;
  float D = RECIPROCAL_PI / (at * ab * e * e), G = V_GGX_SmithCorrelated(sqrt(at * ab), nl, saturate(dot(N, Vd)));
  o.directSpecular += ir * D * G * F_Schlick(m.specularColorBlended, m.specularF90, saturate(dot(Vd, H)));
  o.directDiffuse += ir * BRDF_Lambert(m.diffuseContribution);
}
#undef RE_Direct
#define RE_Direct RE_Direct_Bike
`;

export function bikeMaterial(engine, U) {
  const lite = engine.Q && engine.Q.lite > 0, tel = lite && engine.Q.lite === 1;   // moteur léger : pas de vernis séparé, la peinture vernie est plus lisse
  const m = lite ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0 }) : new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 });
  if (engine.Q && engine.Q.level === 0) m.defines = Object.assign(m.defines || {}, { LITE: '' });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS + VARY)
      .replace('#include <beginnormal_vertex>', `int rowB = int(mod(aPaint2.w, 256.0) + 0.5);
        vec3 objectNormal = vec3(normal);
        if (aTex.z > 99.5) { vec4 o = rowState(5, rowB); o.xy = vec2(0.0); objectNormal = steerTurn(objectNormal, o, rowState(2, rowB).z); }
        { float st = mod(aTex.z, 100.0); if (st > ${K.BOTTLE - 0.5} && st < ${K.BOTTLE + 0.5}) objectNormal = mat3(rowMat(${COL.BOTTLE} * 4, rowB)) * objectNormal; }`)
      .replace('#include <begin_vertex>', `vec3 transformed = bikePoint(position, rowB, 0);
        vMat = aMat; vTex = aTex.xyw; vStuff = aTex.z; vPaint = aPaint; vPaint2 = aPaint2; vBp = position;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        ${engine.shared ? `gMotion = mat3(modelMatrix) * mat3(instanceMatrix) * (transformed - (rowMat((${COL.PARTS} + int(aPaint2.w / 256.0)) * 4, rowB) * vec4(bikePoint(position, rowB, 1), 1.0)).xyz);` : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_pars_fragment>', '#include <normal_pars_fragment>\n' + SEAM + NOISE + (tel ? flatNoise(FRAG_PARS) : FRAG_PARS))
      .replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n' + LIGHT)
      .replace('#include <color_fragment>', 'lodFade(vPaint.w);\ndiffuseColor.rgb = bikeSurface(vColor.rgb);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(kRough, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + (tel ? '' : '\nif (kH != 0.0 || dFdx(kH) != 0.0) normal = bumpN(normal, -vViewPosition, kH, 6.0);'))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += kGlow;')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
        material.clearcoat = kCoat;
        material.clearcoatRoughness = clamp(kCoatR + geometryRoughness, 0.0525, 1.0);
        #else
        material.roughness = mix(material.roughness, clamp(kCoatR + 0.1 + geometryRoughness, 0.0525, 1.0), 0.6 * kCoat);
        #endif`)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nirradiance *= kAO; iblIrradiance *= kAO; radiance *= kAO;');
  };
  m.customProgramCacheKey = () => 'bike-v4' + (tel ? 't' : '');
  engine.prepare(m, { kind: KIND.CHARACTER, air: true, lit: { ao: 'kAO', aoS: 'kAO', rough: 'mix(rg, clamp(kCoatR + 0.1 + gr, 0.0525, 1.0), 0.6 * kCoat)', rim: '0.55' } });   // contour du style animé : plus léger que sur le corps, il couvrirait tout un pneu
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (shader) => {
    shader.uniforms.uBones = U.uBones;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', 'vec3 transformed = bikePoint(position, int(mod(aPaint2.w, 256.0) + 0.5), 0);');
  };
  depth.customProgramCacheKey = () => 'bike-ombre-3';
  return { material: m, depth };
}

/** Voile des rayons lancés : un disque dans le plan de la roue ; aSpin : (rayon intérieur de la jante, nombre de
 *  rayons, vitesse, sombre). Le disque tourne avec la roue. */
export function veilGeometry() {
  const g = new THREE.BufferGeometry(), pos = [], uv = [], nor = [], index = [], S = 48;
  for (let s = 0; s <= S; s++) for (const t of [0, 1]) { const a = s / S * Math.PI * 2; pos.push(0, Math.cos(a), Math.sin(a)); uv.push(a, t); nor.push(1, 0, 0); }
  for (let s = 0; s < S; s++) { const a = s * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

export function veilMaterial(engine) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  if (engine.Q && engine.Q.lite) m.forceSinglePass = true;   // un disque plat : ses deux faces en un seul dessin, un seul programme
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSpin; varying vec2 vR; flat varying vec4 vSpin;')
      .replace('#include <begin_vertex>', 'float rv = mix(0.022, aSpin.x, uv.y); vec3 transformed = position * rv; vR = vec2(rv, uv.x); vSpin = aSpin;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vR; flat varying vec4 vSpin;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        // un rayon (2 mm) balaie pendant la pose (1/200 s) un secteur d'angle sw : chaque secteur est un éventail presque transparent, et
        // l'on voit au travers de la roue ; à grande vitesse, les éventails se rejoignent en un voile uniforme, encore plus léger
        float gap = 6.2832 / vSpin.y, sw = vSpin.z / (vSpin.x + 0.06) * 0.005, d = abs(fract(vR.y / gap) - 0.5) * gap, soft = 0.0012 / vR.x + 0.12 * sw;
        float fan = min(1.0, 0.002 / (sw * vR.x + 0.002)) * (1.0 - smoothstep(0.5 * sw - soft, 0.5 * sw + soft, d)), mean = min(1.0, 0.002 / (gap * vR.x));
        diffuseColor.rgb = vSpin.w > 0.5 ? vec3(0.03) : vec3(0.28);
        diffuseColor.a = clamp(mix(fan, mean, smoothstep(0.55, 1.0, sw / gap)), 0.0, 0.8) * smoothstep(4.5, 7.5, vSpin.z);`);
  };
  m.customProgramCacheKey = () => 'rayons-voile-2';
  engine.prepare(m, { transparent: true });
  return m;
}
